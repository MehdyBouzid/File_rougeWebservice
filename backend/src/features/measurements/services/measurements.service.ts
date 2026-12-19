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
   * 404 si le patient est inconnu, 409 si le lot existe déjà, 400 si une valeur dépasse la capacité
   * de stockage.
   */
  async ingestBatch(dto: MeasurementBatchDto): Promise<BatchReceiptDto> {
    if (!isUuid(dto.patientId)) {
      throw new NotFoundException('Patient introuvable.');
    }

    // Lot, mesures, évaluation des seuils et alertes partagent une transaction :
    // tout est enregistré, ou rien.
    let alertResult: ThresholdEvaluationResult;
    try {
      alertResult = await this.dataSource.transaction((manager) => {
        return this.saveBatchAndEvaluateThresholds(manager, dto);
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '22003'
      ) {
        throw new BadRequestException(
          'Une valeur dépasse la capacité de stockage des mesures.',
        );
      }
      throw error;
    }

    // Après le commit : aucune notification ne part pour un lot annulé.
    this.alertsService.notifyCaregiversOfNewAlerts(
      alertResult.recipientCaregiverIds,
      alertResult.createdAlertIds.length,
    );

    return new BatchReceiptDto(
      dto.batchId,
      dto.patientId,
      dto.measurements.length,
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
      throw new NotFoundException('Patient introuvable.');
    }
    const hasAccess = await this.caregiversService.hasAccessToPatient(
      caregiverId,
      patientId,
    );
    if (!hasAccess) {
      throw new NotFoundException('Patient introuvable.');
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
    dto: MeasurementBatchDto,
  ): Promise<ThresholdEvaluationResult> {
    const patientExists = await this.measurementsRepository.patientExists(
      manager,
      dto.patientId,
    );
    if (!patientExists) {
      throw new NotFoundException('Patient introuvable.');
    }

    await this.registerBatch(manager, dto);

    // Chaque relevé est rattaché au patient du lot.
    const newMeasurements: DeepPartial<Measurement>[] = [];
    for (const receivedMeasurement of dto.measurements) {
      newMeasurements.push({
        idMesure: randomUUID(),
        idPatient: dto.patientId,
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
      dto.patientId,
      savedMeasurements,
    );
  }

  /**
   * Enregistre le lot ; un `batchId` déjà reçu est refusé (409), même avec un contenu identique.
   * La clé primaire du lot le garantit, y compris pour deux envois simultanés.
   */
  private async registerBatch(
    manager: EntityManager,
    dto: MeasurementBatchDto,
  ): Promise<void> {
    try {
      await this.measurementsRepository.registerBatch(
        manager,
        dto.batchId,
        dto.patientId,
      );
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException('Ce lot de mesures a déjà été enregistré.');
      }
      throw error;
    }
  }

  /** Indique si l'erreur est une violation de contrainte d'unicité PostgreSQL (23505). */
  private isUniqueViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const driverError = error.driverError as { code?: string };
    return driverError.code === '23505';
  }
}
