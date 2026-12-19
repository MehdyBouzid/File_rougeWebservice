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
  /** Indique si le soignant suit le patient et dispose d'un consentement actif. */
  canAccessPatient(
    manager: EntityManager,
    patientId: string,
    caregiverId: string,
  ): Promise<boolean> {
    const where = patientsAccessibleTo(caregiverId);
    where.idPatient = patientId;
    return manager.existsBy(Patient, where);
  }

  /**
   * Verrouille en lecture les consentements actifs du soignant pour ce patient, puis indique si l'un
   * d'eux l'est encore. Le verrou protège l'écriture contre un retrait simultané, même avec plusieurs
   * accords ; la revalidation après l'attente est nécessaire car l'instant du filtre SQL peut précéder
   * un retrait ou une expiration.
   */
  async lockActiveConsent(
    manager: EntityManager,
    caregiverId: string,
    patientId: string,
  ): Promise<boolean> {
    const where = activeConsent();
    where.idPatient = patientId;
    where.idSoignant = caregiverId;
    const consents = await manager.getRepository(Consent).find({
      select: { idConsentement: true, dateDebut: true, dateFin: true },
      where: where,
      lock: { mode: 'pessimistic_read' },
    });
    const now = new Date();
    for (const consent of consents) {
      if (getConsentState(consent, now) === 'ACTIF') {
        return true;
      }
    }
    return false;
  }

  /**
   * Retourne les identifiants des soignants qui suivent le patient et ont un consentement actif à
   * l'instant `now`.
   */
  async findRecipientIds(
    manager: EntityManager,
    patientId: string,
    now: Date,
  ): Promise<string[]> {
    const consentFilter = activeConsent(now);
    consentFilter.idPatient = patientId;
    const caregivers = await manager.getRepository(Caregiver).find({
      select: { idSoignant: true },
      where: {
        suivis: { idPatient: patientId },
        consents: consentFilter,
      },
    });
    const caregiverIds: string[] = [];
    for (const caregiver of caregivers) {
      caregiverIds.push(caregiver.idSoignant);
    }
    return caregiverIds;
  }
}
