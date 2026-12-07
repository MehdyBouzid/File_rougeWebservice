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
import type {
  BatchReceiptDto,
  MeasurementPageDto,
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

  async ingestBatch(dto: MeasurementBatchDto): Promise<BatchReceiptDto> {
    if (!isUuid(dto.patientId)) {
      throw new NotFoundException('Patient introuvable.');
    }

    // Lot, mesures, évaluation des seuils et alertes partagent une transaction :
    // tout est enregistré, ou rien.
    const alertResult = await this.dataSource
      .transaction((manager) =>
        this.saveBatchAndEvaluateThresholds(manager, dto),
      )
      .catch((error: unknown) => {
        if (
          error instanceof QueryFailedError &&
          (error.driverError as { code?: string }).code === '22003'
        ) {
          throw new BadRequestException(
            'Une valeur dépasse la capacité de stockage des mesures.',
          );
        }
        throw error;
      });

    // Après le commit : aucune notification ne part pour un lot annulé.
    this.alertsService.notifyCaregiversOfNewAlerts(
      alertResult.recipientCaregiverIds,
      alertResult.createdAlertIds.length,
    );

    return {
      batchId: dto.batchId,
      patientId: dto.patientId,
      count: dto.measurements.length,
    };
  }

  async listPatientMeasurements(
    caregiverId: string,
    patientId: string,
    query: ListMeasurementsQueryDto,
  ): Promise<MeasurementPageDto> {
    // Patient inexistant, non suivi ou sans consentement actif : même 404 (BOLA).
    // Les accès sont contrôlés avant la période (voir docs/api.md).
    if (
      !isUuid(patientId) ||
      !(await this.caregiversService.hasAccessToPatient(caregiverId, patientId))
    ) {
      throw new NotFoundException('Patient introuvable.');
    }

    const { start, end } = parseAndValidateDateRange(
      query.startDate,
      query.endDate,
    );
    const page = query.page ?? 0;
    const size = query.size ?? 50;

    const [measurements, totalItems] =
      await this.measurementsRepository.listForPatient(
        patientId,
        start,
        end,
        page,
        size,
      );
    const totalPages = Math.ceil(totalItems / size);

    return {
      items: measurements.map((measurement) => ({
        horodatage: measurement.horodatage.toISOString(),
        frequenceCardiaque: measurement.frequenceCardiaque,
        spo2: measurement.spo2,
        pas: measurement.pas,
      })),
      page,
      size,
      totalItems,
      totalPages,
      links: buildPaginationLinks(
        `/patients/${encodeURIComponent(patientId)}/measurements`,
        page,
        size,
        totalPages,
        { startDate: query.startDate, endDate: query.endDate },
      ),
    };
  }

  // Corps de la transaction d'ingestion : chaque étape lit le résultat de la précédente.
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
    for (const item of dto.measurements) {
      newMeasurements.push({
        idMesure: randomUUID(),
        idPatient: dto.patientId,
        horodatage: new Date(item.horodatage),
        frequenceCardiaque: item.frequenceCardiaque,
        spo2: item.spo2,
        pas: item.pas,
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

  // Un batchId déjà reçu est refusé, même avec un contenu identique : la clé primaire du lot
  // le garantit, y compris pour deux envois simultanés.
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

  private isUniqueViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const { code } = error.driverError as { code?: string };
    return code === '23505';
  }
}
