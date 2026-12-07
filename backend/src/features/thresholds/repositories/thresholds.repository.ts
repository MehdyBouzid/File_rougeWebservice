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

  // `manager` : le contrôle d'accès reste dans la transaction des écritures.
  canAccessPatient(
    manager: EntityManager,
    patientId: string,
    caregiverId: string,
  ): Promise<boolean> {
    return manager.existsBy(Patient, {
      idPatient: patientId,
      ...patientsAccessibleTo(caregiverId),
    });
  }

  listForPatient(patientId: string): Promise<Threshold[]> {
    return this.thresholds.find({
      where: { idPatient: patientId },
      order: { idSeuil: 'ASC' },
    });
  }

  findForPatient(
    seuilId: string,
    patientId: string,
  ): Promise<Threshold | null> {
    return this.thresholds.findOneBy({
      idSeuil: seuilId,
      idPatient: patientId,
    });
  }

  // Le verrou et le contrôle If-Match doivent appartenir à la même transaction.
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

  async save(
    manager: EntityManager,
    data: DeepPartial<Threshold>,
  ): Promise<Threshold> {
    const repository = manager.getRepository(Threshold);
    const { idSeuil } = await repository.save(data);
    // Relire les NUMERIC arrondis par PostgreSQL avant de construire la réponse et son futur ETag.
    return repository.findOneByOrFail({ idSeuil });
  }
}
