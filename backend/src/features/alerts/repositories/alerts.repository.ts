import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type DeepPartial, EntityManager, Repository } from 'typeorm';
import { periodBetween } from '../../../persistence/period-filter';
import { patientsAccessibleTo } from '../../consents/consent-validity';
import { Threshold } from '../../thresholds/entities/threshold.entity';
import { AlertRecipient } from '../entities/alert-recipient.entity';
import { Alert, AlertStatus } from '../entities/alert.entity';

export interface AlertFilters {
  patientId?: string;
  status?: AlertStatus;
  start?: Date;
  end?: Date;
}

@Injectable()
export class AlertsRepository {
  constructor(
    @InjectRepository(Alert) private readonly alerts: Repository<Alert>,
  ) {}

  findActiveThresholds(
    manager: EntityManager,
    patientId: string,
  ): Promise<Threshold[]> {
    return manager
      .getRepository(Threshold)
      .findBy({ idPatient: patientId, actif: true });
  }

  async saveAll(
    manager: EntityManager,
    alerts: DeepPartial<Alert>[],
  ): Promise<void> {
    await manager.getRepository(Alert).save(alerts);
  }

  async addRecipients(
    manager: EntityManager,
    recipients: DeepPartial<AlertRecipient>[],
  ): Promise<void> {
    if (recipients.length === 0) return;
    await manager.getRepository(AlertRecipient).insert(recipients);
  }

  // Transition atomique : l'UPDATE ne réussit que si l'alerte est encore ACTIVE. Deux
  // acquittements simultanés sont donc sérialisés par PostgreSQL, et un seul aboutit.
  async updateStatusIfActive(
    manager: EntityManager,
    alertId: string,
    statut: AlertStatus,
  ): Promise<boolean> {
    const { affected } = await manager
      .getRepository(Alert)
      .update({ idAlerte: alertId, statut: AlertStatus.ACTIVE }, { statut });
    return affected === 1;
  }

  // Alertes des patients accessibles au soignant (suivi + consentement actif), filtrées
  // avant le comptage et la pagination. Le patient n'est lu que par son identité.
  listAccessible(
    caregiverId: string,
    filters: AlertFilters,
    page: number,
    size: number,
  ): Promise<[Alert[], number]> {
    return this.alerts.findAndCount({
      select: {
        idAlerte: true,
        horodatage: true,
        statut: true,
        seuil: { idSeuil: true, typeMesure: true },
        mesure: {
          idMesure: true,
          idPatient: true,
          patient: { idPatient: true, nom: true, prenom: true },
        },
      },
      relations: { seuil: true, mesure: { patient: true } },
      where: {
        statut: filters.status,
        horodatage: periodBetween(filters.start, filters.end),
        mesure: {
          idPatient: filters.patientId,
          patient: patientsAccessibleTo(caregiverId),
        },
      },
      order: { horodatage: 'DESC', idAlerte: 'ASC' },
      skip: page * size,
      take: size,
    });
  }

  findAccessible(
    caregiverId: string,
    alertId: string,
    manager?: EntityManager,
  ): Promise<Alert | null> {
    const repository = manager ? manager.getRepository(Alert) : this.alerts;
    return repository.findOne({
      select: {
        idAlerte: true,
        horodatage: true,
        valeurSeuil: true,
        statut: true,
        seuil: { idSeuil: true, typeMesure: true },
        mesure: {
          idMesure: true,
          idPatient: true,
          frequenceCardiaque: true,
          spo2: true,
          pas: true,
        },
      },
      relations: { seuil: true, mesure: true },
      where: {
        idAlerte: alertId,
        mesure: { patient: patientsAccessibleTo(caregiverId) },
      },
    });
  }
}
