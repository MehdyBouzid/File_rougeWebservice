import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type DeepPartial, type EntityManager } from 'typeorm';
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
} from '../../../common/http/pagination-query.dto';
import { buildPaginationLinks } from '../../../common/http/pagination.util';
import { MeasurementType } from '../../../common/types/measurement-type.enum';
import {
  isUuid,
  parseAndValidateDateRange,
} from '../../../common/validation/validation.utils';
import { CaregiversService } from '../../caregivers/services/caregivers.service';
import type { Measurement } from '../../measurements/entities/measurement.entity';
import type { Threshold } from '../../thresholds/entities/threshold.entity';
import {
  AlertDetailDto,
  type AlertPageDto,
  AlertSummaryDto,
} from '../dto/alert-response.dto';
import type { AlertUpdateDto } from '../dto/alert-update.dto';
import type { ListAlertsQueryDto } from '../dto/list-alerts-query.dto';
import { type Alert, AlertStatus } from '../entities/alert.entity';
import { AlertsRepository } from '../repositories/alerts.repository';

export interface ThresholdEvaluationResult {
  createdAlertIds: string[];
  recipientCaregiverIds: string[];
}

const GENERIC_PUSH_MESSAGE =
  'Une nouvelle alerte nécessite votre attention. Connectez-vous à Veillo pour la consulter.';

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly alertsRepository: AlertsRepository,
    private readonly dataSource: DataSource,
    private readonly caregiversService: CaregiversService,
  ) {}

  /**
   * Crée les alertes des mesures qui franchissent un seuil actif, avec leurs destinataires. Appelée dans la
   * transaction d'ingestion : alertes et destinataires suivent les mesures enregistrées, ou sont annulés avec elles.
   */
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
          idAlerte: idAlerte,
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
    await this.alertsRepository.insertAll(manager, alerts);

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
        recipients.push({ idAlerte: idAlerte, idSoignant: idSoignant });
      }
    }
    await this.alertsRepository.addRecipients(manager, recipients);

    return {
      createdAlertIds: createdAlertIds,
      recipientCaregiverIds: recipientCaregiverIds,
    };
  }

  /**
   * Prépare la notification push des nouvelles alertes ; sans alerte ni destinataire, ne fait rien.
   */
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

  /** Retourne la page d'alertes accessibles au soignant, avec totaux et liens de navigation. */
  async listAlerts(
    caregiverId: string,
    query: ListAlertsQueryDto,
  ): Promise<AlertPageDto> {
    const dateRange = parseAndValidateDateRange(query.startDate, query.endDate);
    let page = DEFAULT_PAGE;
    if (query.page !== undefined) {
      page = query.page;
    }
    let size = DEFAULT_PAGE_SIZE;
    if (query.size !== undefined) {
      size = query.size;
    }

    // Un soignant inexploitable ou un filtre patientId invalide, inexistant ou inaccessible
    // donne une liste vide en 200 (jamais 403 ni 404) : un filtre n'élargit aucun droit.
    let alerts: Alert[] = [];
    let totalItems = 0;
    let areIdentifiersValid = isUuid(caregiverId);
    if (areIdentifiersValid && query.patientId) {
      areIdentifiersValid = isUuid(query.patientId);
    }
    if (areIdentifiersValid) {
      const accessibleAlertsWithCount =
        await this.alertsRepository.listAccessible(
          caregiverId,
          {
            patientId: query.patientId,
            status: query.status,
            start: dateRange.start,
            end: dateRange.end,
          },
          page,
          size,
        );
      alerts = accessibleAlertsWithCount[0];
      totalItems = accessibleAlertsWithCount[1];
    }
    const totalPages = Math.ceil(totalItems / size);

    const items: AlertSummaryDto[] = [];
    for (const alert of alerts) {
      items.push(new AlertSummaryDto(alert));
    }

    return {
      items: items,
      page: page,
      size: size,
      totalItems: totalItems,
      totalPages: totalPages,
      links: buildPaginationLinks('/alerts', page, size, totalPages, {
        patientId: query.patientId,
        status: query.status,
        startDate: query.startDate,
        endDate: query.endDate,
      }),
    };
  }

  /** Retourne le détail d'une alerte accessible au soignant, ou 404. */
  async getAlertDetail(
    caregiverId: string,
    alertId: string,
  ): Promise<AlertDetailDto> {
    const alert = await this.findAccessibleAlert(caregiverId, alertId);
    return this.toAlertDetailDto(alert);
  }

  /**
   * Acquitte une alerte dans une transaction : 404 si elle est inaccessible, 409 si elle est déjà
   * traitée.
   */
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

  /**
   * Retourne l'alerte accessible au soignant. Alerte inexistante, patient non suivi ou sans
   * consentement actif donnent le même 404 (protection BOLA).
   */
  private async findAccessibleAlert(
    caregiverId: string,
    alertId: string,
    manager?: EntityManager,
  ): Promise<Alert> {
    if (!isUuid(caregiverId) || !isUuid(alertId)) {
      throw new NotFoundException('Alerte introuvable.');
    }

    // Sans transaction en cours, le Repository utilise son propre accès (appel à 2 arguments).
    let alert: Alert | null;
    if (manager) {
      alert = await this.alertsRepository.findAccessible(
        caregiverId,
        alertId,
        manager,
      );
    } else {
      alert = await this.alertsRepository.findAccessible(caregiverId, alertId);
    }
    if (!alert) {
      throw new NotFoundException('Alerte introuvable.');
    }
    return alert;
  }

  /**
   * Retourne le champ de la mesure surveillé par le type de seuil ; c'est aussi la `valeurMesuree`
   * exposée.
   */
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

  /**
   * Retourne la borne franchie, ou `null` si la valeur est dans l'intervalle.
   * Une valeur égale à une borne n'est pas un dépassement.
   */
  private findBreachedBound(
    value: number,
    threshold: Threshold,
  ): number | null {
    if (value < threshold.valeurMin) return threshold.valeurMin;
    if (value > threshold.valeurMax) return threshold.valeurMax;
    return null;
  }

  /** Construit le détail de l'alerte avec la valeur mesurée du champ surveillé. */
  private toAlertDetailDto(alert: Alert): AlertDetailDto {
    const measuredValue = this.getMeasuredValue(
      alert.mesure,
      alert.seuil.typeMesure,
    );
    return new AlertDetailDto(alert, measuredValue);
  }
}
