import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { isUuid } from '../../../common/validation/validation.utils';
import { CaregiversRepository } from '../repositories/caregivers.repository';

// Le soignant n’a pas d’endpoint (voir le contrat Soignants) : ce Service porte ses relations
// avec les patients. Suivi (SUIVRE) et consentement actif sont toujours exigés ensemble.
@Injectable()
export class CaregiversService {
  constructor(
    private readonly caregiversRepository: CaregiversRepository,
    private readonly dataSource: DataSource,
  ) {}

  async hasAccessToPatient(
    caregiverId: string,
    patientId: string,
  ): Promise<boolean> {
    if (!isUuid(caregiverId) || !isUuid(patientId)) {
      return false;
    }
    return this.caregiversRepository.canAccessPatient(
      this.dataSource.manager,
      patientId,
      caregiverId,
    );
  }

  // À appeler dans une transaction d'écriture, avant de modifier des données du patient.
  lockActiveConsent(
    manager: EntityManager,
    caregiverId: string,
    patientId: string,
  ): Promise<boolean> {
    return this.caregiversRepository.lockActiveConsent(
      manager,
      caregiverId,
      patientId,
    );
  }

  // Destinataires d’une alerte (RECEVOIR) : les soignants qui suivent le patient avec un
  // consentement actif à `now`. `manager` garde la lecture dans la transaction d’ingestion.
  async getCaregiversForPatient(
    manager: EntityManager,
    patientId: string,
    now: Date,
  ): Promise<string[]> {
    if (!isUuid(patientId)) {
      return [];
    }
    return this.caregiversRepository.findRecipientIds(manager, patientId, now);
  }
}
