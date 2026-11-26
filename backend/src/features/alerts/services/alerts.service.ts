import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type DeepPartial, type EntityManager } from 'typeorm';
import { buildPaginationLinks } from '../../../common/http/pagination.util';
import { MeasurementType } from '../../../common/types/measurement-type.enum';
import {
  isUuid,
  parseAndValidateDateRange,
} from '../../../common/validation/validation.utils';
import { CaregiversService } from '../../caregivers/services/caregivers.service';
import type { Measurement } from '../../measurements/entities/measurement.entity';
import type { Threshold } from '../../thresholds/entities/threshold.entity';
import type { AlertDetailDto, AlertPageDto } from '../dto/alert-response.dto';
import type { AlertUpdateDto } from '../dto/alert-update.dto';
import type { ListAlertsQueryDto } from '../dto/list-alerts-query.dto';
import { type Alert, AlertStatus } from '../entities/alert.entity';
import { AlertsRepository } from '../repositories/alerts.repository';

export interface ThresholdEvaluationResult {
  createdAlertIds: string[];
  recipientCaregiverIds: string[];
}

const GENERIC_PUSH_MESSAGE =
  'Une nouvelle alerte nécessite votre attention. Connectez-vous à Veillo pour la consulter .';

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly alertsRepository: AlertsRepository,
    private readonly dataSource: DataSource,
    private readonly caregiversService: CaregiversService,
  ) {}

  // Appelée dans la transaction d'ingestion : les alertes et leurs destinataires suivent les
  // mesures enregistrées, ou sont annulés avec elles.
  async evaluateMeasurementsAndCreateAlerts(
    manager: EntityManager,
    patientId: string,
    measurements: Measurement[],
  ): Promise<ThresholdEvaluationResult> {
    const thresholds = await this.alertsRepository.findActiveThresholds(
      manager,
      patientId,
    );
    const createdAt = new Date();

    // Une mesure peut dépasser plusieurs seuils : une alerte ACTIVE par couple (mesure, seuil)
    // en dépassement, qui garde la borne franchie dans `valeurSeuil`.
    const alerts: DeepPartial<Alert>[] = [];
    const createdAlertIds: string[] = [];
    for (const measurement of measurements) {
      for (const threshold of thresholds) {
        const measuredValue = this.getMeasuredValue(
          measurement,
          threshold.typeMesure,
        );
        const breachedBound = this.findBreachedBound(measuredValue, threshold);
        if (breachedBound === null) continue;

        const idAlerte = randomUUID();
        createdAlertIds.push(idAlerte);
        alerts.push({
          idAlerte,
          horodatage: createdAt,
          valeurSeuil: breachedBound,
          statut: AlertStatus.ACTIVE,
          idMesure: measurement.idMesure,
          idSeuil: threshold.idSeuil,
        });
      }
    }
    if (alerts.length === 0) {
      return { createdAlertIds: [], recipientCaregiverIds: [] };
    }
    await this.alertsRepository.saveAll(manager, alerts);

    // Destinataires : les soignants qui suivent le patient avec un consentement actif au
    // moment de la création. Chacun reçoit toutes les alertes créées.
    const recipientCaregiverIds =
      await this.caregiversService.getCaregiversForPatient(
        manager,
        patientId,
        createdAt,
      );
    const recipients: Array<{ idAlerte: string; idSoignant: string }> = [];
    for (const idAlerte of createdAlertIds) {
      for (const idSoignant of recipientCaregiverIds) {
        recipients.push({ idAlerte, idSoignant });
      }
    }
    await this.alertsRepository.addRecipients(manager, recipients);

    return { createdAlertIds, recipientCaregiverIds };
  }

  notifyCaregiversOfNewAlerts(
    recipientCaregiverIds: string[],
    alertsCount: number,
  ): void {
    if (alertsCount <= 0 || recipientCaregiverIds.length === 0) {
      return;
    }
    // Message strictement générique : aucune donnée de santé ni identité patient dans les notifications ou logs.
    this.logger.log(
      `Notification push générique préparée (${alertsCount} alerte(s), ${recipientCaregiverIds.length} destinataire(s)) : "${GENERIC_PUSH_MESSAGE}"`,
    );
  }

  async listAlerts(
    caregiverId: string,
    query: ListAlertsQueryDto,
  ): Promise<AlertPageDto> {
    const { start, end } = parseAndValidateDateRange(
      query.startDate,
      query.endDate,
    );
    const page = query.page ?? 0;
    const size = query.size ?? 50;

    // Un soignant inexploitable ou un filtre patientId invalide, inexistant ou inaccessible
    // donne une liste vide en 200 (jamais 403 ni 404) : un filtre n'élargit aucun droit.
    let alerts: Alert[] = [];
    let totalItems = 0;
    const identifiersAreValid =
      isUuid(caregiverId) && (!query.patientId || isUuid(query.patientId));
    if (identifiersAreValid) {
      [alerts, totalItems] = await this.alertsRepository.listAccessible(
        caregiverId,
        { patientId: query.patientId, status: query.status, start, end },
        page,
        size,
      );
    }
    const totalPages = Math.ceil(totalItems / size);

    return {
      items: alerts.map((alert) => ({
        alertId: alert.idAlerte,
        patientId: alert.mesure.idPatient,
        nomPatient: alert.mesure.patient.nom ?? '',
        prenomPatient: alert.mesure.patient.prenom ?? '',
        typeMesure: alert.seuil.typeMesure,
        horodatage: alert.horodatage.toISOString(),
        statut: alert.statut,
      })),
      page,
      size,
      totalItems,
      totalPages,
      links: buildPaginationLinks('/alerts', page, size, totalPages, {
        patientId: query.patientId,
        status: query.status,
        startDate: query.startDate,
        endDate: query.endDate,
      }),
    };
  }

  async getAlertDetail(
    caregiverId: string,
    alertId: string,
  ): Promise<AlertDetailDto> {
    const alert = await this.findAccessibleAlert(caregiverId, alertId);
    return this.toAlertDetailDto(alert);
  }

  acknowledgeAlert(
    caregiverId: string,
    alertId: string,
    dto: AlertUpdateDto,
  ): Promise<AlertDetailDto> {
    return this.dataSource.transaction(async (manager) => {
      const alert = await this.findAccessibleAlert(
        caregiverId,
        alertId,
        manager,
      );

      // Le verrou partagé sur le consentement fait attendre un retrait simultané jusqu'à la fin
      // de l'acquittement ; si le retrait est déjà en cours, il est vu ici : accès refusé.
      const consentIsActive = await this.caregiversService.lockActiveConsent(
        manager,
        caregiverId,
        alert.mesure.idPatient,
      );
      if (!consentIsActive) throw new NotFoundException('Alerte introuvable.');

      // La transition est atomique : si deux soignants acquittent en même temps, un seul
      // UPDATE aboutit et l'autre reçoit 409.
      const updated = await this.alertsRepository.updateStatusIfActive(
        manager,
        alertId,
        dto.statut,
      );
      if (!updated) {
        throw new ConflictException(
          "L'alerte est déjà traitée et ne peut pas être modifiée.",
        );
      }

      alert.statut = dto.statut;
      return this.toAlertDetailDto(alert);
    });
  }

  // Alerte inexistante, patient non suivi ou sans consentement actif : même 404 (BOLA).
  private async findAccessibleAlert(
    caregiverId: string,
    alertId: string,
    manager?: EntityManager,
  ): Promise<Alert> {
    if (isUuid(caregiverId) && isUuid(alertId)) {
      const alert = manager
        ? await this.alertsRepository.findAccessible(
            caregiverId,
            alertId,
            manager,
          )
        : await this.alertsRepository.findAccessible(caregiverId, alertId);
      if (alert) return alert;
    }
    throw new NotFoundException('Alerte introuvable.');
  }

  // Chaque type de seuil surveille un champ de la mesure ; c'est aussi la `valeurMesuree` exposée.
  private getMeasuredValue(
    measurement: Pick<Measurement, 'frequenceCardiaque' | 'spo2' | 'pas'>,
    typeMesure: MeasurementType,
  ): number {
    switch (typeMesure) {
      case MeasurementType.FREQUENCE_CARDIAQUE:
        return measurement.frequenceCardiaque;
      case MeasurementType.SPO2:
        return measurement.spo2;
      case MeasurementType.PAS:
        return measurement.pas;
    }
  }

  // Renvoie la borne franchie, ou null si la valeur est dans l'intervalle.
  // Une valeur égale à une borne n'est pas un dépassement.
  private findBreachedBound(
    value: number,
    threshold: Threshold,
  ): number | null {
    if (value < threshold.valeurMin) return threshold.valeurMin;
    if (value > threshold.valeurMax) return threshold.valeurMax;
    return null;
  }

  private toAlertDetailDto(alert: Alert): AlertDetailDto {
    return {
      alertId: alert.idAlerte,
      patientId: alert.mesure.idPatient,
      typeMesure: alert.seuil.typeMesure,
      valeurMesuree: this.getMeasuredValue(
        alert.mesure,
        alert.seuil.typeMesure,
      ),
      valeurSeuil: alert.valeurSeuil,
      statut: alert.statut,
      horodatage: alert.horodatage.toISOString(),
    };
  }
}
