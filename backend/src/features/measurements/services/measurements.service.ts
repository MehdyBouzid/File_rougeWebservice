import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  type DeepPartial,
  type EntityManager,
  QueryFailedError,
} from 'typeorm';
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
} from '../../../common/http/pagination-query.dto';
import { buildPaginationLinks } from '../../../common/http/pagination.util';
import {
  isUuid,
  parseAndValidateDateRange,
} from '../../../common/validation/validation.utils';
import {
  AlertsService,
  type ThresholdEvaluationResult,
} from '../../alerts/services/alerts.service';
import { CaregiversService } from '../../caregivers/services/caregivers.service';
import type { ListMeasurementsQueryDto } from '../dto/list-measurements-query.dto';
import type { MeasurementBatchDto } from '../dto/measurement-batch.dto';
import {
  BatchReceiptDto,
  type MeasurementPageDto,
  MeasurementResponseDto,
} from '../dto/measurement-response.dto';
import type { Measurement } from '../entities/measurement.entity';
import { MeasurementsRepository } from '../repositories/measurements.repository';

const PATIENT_NOT_FOUND = 'Patient introuvable.';

@Injectable()
export class MeasurementsService {
  constructor(
    private readonly measurementsRepository: MeasurementsRepository,
    private readonly dataSource: DataSource,
    private readonly caregiversService: CaregiversService,
    private readonly alertsService: AlertsService,
  ) {}

  /**
   * Enregistre un lot de mesures et crée les alertes de dépassement de seuil, en une transaction.
   * 404 si le patient est inconnu ou n'est pas celui de la montre émettrice, 409 si le lot existe
   * déjà, 400 si une valeur dépasse la capacité de stockage.
   */
  async ingestBatch(
    watchPatientId: string,
    batch: MeasurementBatchDto,
  ): Promise<BatchReceiptDto> {
    if (!isUuid(batch.patientId)) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }
    // Une montre n'écrit que pour son patient ; la casse ne change pas un UUID.
    if (batch.patientId.toLowerCase() !== watchPatientId.toLowerCase()) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    // Lot, mesures, évaluation des seuils et alertes partagent une transaction :
    // tout est enregistré, ou rien.
    let thresholdEvaluation: ThresholdEvaluationResult;
    try {
      thresholdEvaluation = await this.dataSource.transaction((manager) => {
        return this.saveBatchAndEvaluateThresholds(manager, batch);
      });
    } catch (error) {
      // 22003 : valeur numérique hors de la capacité de la colonne PostgreSQL.
      if (this.hasPostgresErrorCode(error, '22003')) {
        throw new BadRequestException(
          'Une valeur dépasse la capacité de stockage des mesures.',
        );
      }
      throw error;
    }

    // Après le commit : aucune notification ne part pour un lot annulé.
    this.alertsService.notifyCaregiversOfNewAlerts(
      thresholdEvaluation.recipientCaregiverIds,
      thresholdEvaluation.createdAlertIds.length,
    );

    return new BatchReceiptDto(
      batch.batchId,
      batch.patientId,
      batch.measurements.length,
    );
  }

  /**
   * Retourne la page de mesures d'un patient accessible au soignant, avec totaux et liens de
   * navigation.
   */
  async listPatientMeasurements(
    caregiverId: string,
    patientId: string,
    query: ListMeasurementsQueryDto,
  ): Promise<MeasurementPageDto> {
    // Patient inexistant, non suivi ou sans consentement actif : même 404 (BOLA).
    // Les accès sont contrôlés avant la période (voir docs/api.md).
    if (!isUuid(patientId)) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }
    const hasAccess = await this.caregiversService.hasAccessToPatient(
      caregiverId,
      patientId,
    );
    if (!hasAccess) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    const dateRange = parseAndValidateDateRange(query.startDate, query.endDate);
    let page = DEFAULT_PAGE;
    if (query.page !== undefined) {
      page = query.page;
    }
    let size = DEFAULT_PAGE_SIZE;
    if (query.size !== undefined) {
      size = query.size;
    }

    const measurementsWithCount =
      await this.measurementsRepository.listForPatient(
        patientId,
        dateRange.start,
        dateRange.end,
        page,
        size,
      );
    const measurements = measurementsWithCount[0];
    const totalItems = measurementsWithCount[1];
    const totalPages = Math.ceil(totalItems / size);

    const measurementDtos: MeasurementResponseDto[] = [];
    for (const measurement of measurements) {
      measurementDtos.push(new MeasurementResponseDto(measurement));
    }

    return {
      items: measurementDtos,
      page: page,
      size: size,
      totalItems: totalItems,
      totalPages: totalPages,
      links: buildPaginationLinks(
        `/patients/${encodeURIComponent(patientId)}/measurements`,
        page,
        size,
        totalPages,
        { startDate: query.startDate, endDate: query.endDate },
      ),
    };
  }

  /**
   * Exécute les étapes de la transaction d'ingestion : lot, mesures, puis évaluation des seuils.
   * Chaque étape lit le résultat de la précédente.
   */
  private async saveBatchAndEvaluateThresholds(
    manager: EntityManager,
    batch: MeasurementBatchDto,
  ): Promise<ThresholdEvaluationResult> {
    const patientExists = await this.measurementsRepository.patientExists(
      manager,
      batch.patientId,
    );
    if (!patientExists) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    await this.registerBatch(manager, batch);

    // Chaque relevé est rattaché au patient du lot.
    const newMeasurements: DeepPartial<Measurement>[] = [];
    for (const receivedMeasurement of batch.measurements) {
      newMeasurements.push({
        idMesure: randomUUID(),
        idPatient: batch.patientId,
        horodatage: new Date(receivedMeasurement.horodatage),
        frequenceCardiaque: receivedMeasurement.frequenceCardiaque,
        spo2: receivedMeasurement.spo2,
        pas: receivedMeasurement.pas,
      });
    }
    const savedMeasurements = await this.measurementsRepository.saveAll(
      manager,
      newMeasurements,
    );

    return this.alertsService.evaluateMeasurementsAndCreateAlerts(
      manager,
      batch.patientId,
      savedMeasurements,
    );
  }

  /**
   * Enregistre le lot ; un `batchId` déjà reçu est refusé (409), même avec un contenu identique.
   * La clé primaire du lot le garantit, y compris pour deux envois simultanés.
   */
  private async registerBatch(
    manager: EntityManager,
    batch: MeasurementBatchDto,
  ): Promise<void> {
    try {
      await this.measurementsRepository.registerBatch(
        manager,
        batch.batchId,
        batch.patientId,
      );
    } catch (error) {
      // 23505 : violation de contrainte d'unicité PostgreSQL.
      if (this.hasPostgresErrorCode(error, '23505')) {
        throw new ConflictException('Ce lot de mesures a déjà été enregistré.');
      }
      throw error;
    }
  }

  /** Indique si l'erreur est un refus de PostgreSQL portant le code demandé. */
  private hasPostgresErrorCode(error: unknown, expectedCode: string): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }
    const driverError = error.driverError as { code?: string };
    return driverError.code === expectedCode;
  }
}
