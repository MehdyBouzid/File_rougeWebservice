import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  activeConsent,
  getConsentState,
  patientsAccessibleTo,
} from '../../consents/consent-validity';
import { Consent } from '../../consents/entities/consent.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { Caregiver } from '../entities/caregiver.entity';

@Injectable()
export class CaregiversRepository {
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

  // Verrouiller les candidats protège l’écriture face au retrait, même avec plusieurs accords.
  // Revalider après l’attente : l’instant du filtre SQL peut précéder un retrait ou une expiration.
  async lockActiveConsent(
    manager: EntityManager,
    caregiverId: string,
    patientId: string,
  ): Promise<boolean> {
    const consents = await manager.getRepository(Consent).find({
      select: { idConsentement: true, dateDebut: true, dateFin: true },
      where: {
        idPatient: patientId,
        idSoignant: caregiverId,
        ...activeConsent(),
      },
      lock: { mode: 'pessimistic_read' },
    });
    const now = new Date();
    return consents.some(
      (consent) => getConsentState(consent, now) === 'ACTIF',
    );
  }

  // Soignants qui suivent le patient et ont un consentement actif de ce patient à l'instant `now`.
  async findRecipientIds(
    manager: EntityManager,
    patientId: string,
    now: Date,
  ): Promise<string[]> {
    const caregivers = await manager.getRepository(Caregiver).find({
      select: { idSoignant: true },
      where: {
        suivis: { idPatient: patientId },
        consents: { idPatient: patientId, ...activeConsent(now) },
      },
    });
    return caregivers.map((caregiver) => caregiver.idSoignant);
  }
}
