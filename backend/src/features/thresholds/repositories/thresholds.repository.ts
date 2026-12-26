import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type DeepPartial, EntityManager, Repository } from 'typeorm';
import { patientsAccessibleTo } from '../../consents/consent-validity';
import { Patient } from '../../patients/entities/patient.entity';
import { Threshold } from '../entities/threshold.entity';

@Injectable()
export class ThresholdsRepository {
  constructor(
    @InjectRepository(Threshold)
    private readonly thresholds: Repository<Threshold>,
  ) {}

  /**
   * Indique si le soignant suit le patient avec un consentement actif. `manager` garde le contrôle
   * d'accès dans la transaction des écritures.
   */
  canAccessPatient(
    manager: EntityManager,
    patientId: string,
    caregiverId: string,
  ): Promise<boolean> {
    const where = patientsAccessibleTo(caregiverId);
    where.idPatient = patientId;
    return manager.existsBy(Patient, where);
  }

  /** Retourne les seuils d'un patient, triés par identifiant. */
  listForPatient(patientId: string): Promise<Threshold[]> {
    return this.thresholds.find({
      where: { idPatient: patientId },
      order: { idSeuil: 'ASC' },
    });
  }

  /** Retourne un seuil appartenant au patient, ou `null`. */
  findForPatient(
    seuilId: string,
    patientId: string,
  ): Promise<Threshold | null> {
    return this.thresholds.findOneBy({
      idSeuil: seuilId,
      idPatient: patientId,
    });
  }

  /**
   * Lit un seuil du patient avec un verrou d'écriture : le verrou et le contrôle If-Match doivent
   * appartenir à la même transaction.
   */
  findForPatientForUpdate(
    manager: EntityManager,
    seuilId: string,
    patientId: string,
  ): Promise<Threshold | null> {
    return manager.getRepository(Threshold).findOne({
      where: { idSeuil: seuilId, idPatient: patientId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /**
   * Enregistre le seuil puis le relit, pour retourner les valeurs telles que PostgreSQL les a
   * stockées.
   */
  async save(
    manager: EntityManager,
    thresholdToSave: DeepPartial<Threshold>,
  ): Promise<Threshold> {
    const repository = manager.getRepository(Threshold);
    const savedThreshold = await repository.save(thresholdToSave);
    // Relire les NUMERIC arrondis par PostgreSQL avant de construire la réponse et son futur ETag.
    return repository.findOneByOrFail({ idSeuil: savedThreshold.idSeuil });
  }
}
