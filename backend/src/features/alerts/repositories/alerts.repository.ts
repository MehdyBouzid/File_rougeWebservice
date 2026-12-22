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

  /** Retourne les seuils actifs du patient, lus dans la transaction `manager`. */
  findActiveThresholds(
    manager: EntityManager,
    patientId: string,
  ): Promise<Threshold[]> {
    return manager
      .getRepository(Threshold)
      .findBy({ idPatient: patientId, actif: true });
  }

  /**
   * Insère les alertes en une requête. Les identifiants sont générés par l'application : un INSERT direct
   * suffit, sans la lecture préalable de `save()`.
   */
  async insertAll(
    manager: EntityManager,
    alerts: DeepPartial<Alert>[],
  ): Promise<void> {
    await manager.getRepository(Alert).insert(alerts);
  }

  /**
   * Associe les alertes à leurs soignants destinataires (RECEVOIR) ; sans destinataire, n'écrit
   * rien.
   */
  async addRecipients(
    manager: EntityManager,
    recipients: DeepPartial<AlertRecipient>[],
  ): Promise<void> {
    if (recipients.length === 0) return;
    await manager.getRepository(AlertRecipient).insert(recipients);
  }

  /**
   * Change le statut d'une alerte seulement si elle est encore ACTIVE, et indique si la transition a eu lieu.
   * Deux acquittements simultanés sont sérialisés par PostgreSQL : un seul aboutit.
   */
  async updateStatusIfActive(
    manager: EntityManager,
    alertId: string,
    statut: AlertStatus,
  ): Promise<boolean> {
    const updateResult = await manager
      .getRepository(Alert)
      .update(
        { idAlerte: alertId, statut: AlertStatus.ACTIVE },
        { statut: statut },
      );
    return updateResult.affected === 1;
  }

  /**
   * Retourne une page d'alertes des patients accessibles au soignant (suivi et consentement actif), avec le total.
   * L'accès est filtré avant le comptage et la pagination ; le patient n'est lu que par son identité.
   */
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

  /**
   * Retourne une alerte avec sa mesure et son seuil si son patient est accessible au soignant,
   * sinon `null`.
   */
  findAccessible(
    caregiverId: string,
    alertId: string,
    manager?: EntityManager,
  ): Promise<Alert | null> {
    // Sans transaction en cours, le Repository utilise son propre accès.
    let repository = this.alerts;
    if (manager) {
      repository = manager.getRepository(Alert);
    }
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
