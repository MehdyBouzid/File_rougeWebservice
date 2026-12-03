import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import type { Caregiver } from '../../caregivers/entities/caregiver.entity';
import { Consent } from '../entities/consent.entity';

// Lecture minimale : le patient ne voit du soignant que son identité (ni e-mail, ni spécialité).
export type ConsentWithCaregiver = Pick<
  Consent,
  'idConsentement' | 'dateDebut' | 'dateFin'
> & {
  soignant: Pick<Caregiver, 'idSoignant' | 'nom' | 'prenom'>;
};

@Injectable()
export class ConsentsRepository {
  constructor(
    @InjectRepository(Consent) private readonly consents: Repository<Consent>,
  ) {}

  listForPatient(patientId: string): Promise<ConsentWithCaregiver[]> {
    return this.consents.find({
      select: {
        idConsentement: true,
        dateDebut: true,
        dateFin: true,
        soignant: { idSoignant: true, nom: true, prenom: true },
      },
      relations: { soignant: true },
      where: { idPatient: patientId },
      order: { idConsentement: 'ASC' },
    });
  }

  // Le verrou sérialise deux retraits simultanés : le second lit la date de fin du premier.
  findForPatientForUpdate(
    manager: EntityManager,
    consentId: string,
    patientId: string,
  ): Promise<Consent | null> {
    return manager.getRepository(Consent).findOne({
      select: { idConsentement: true, dateDebut: true, dateFin: true },
      where: { idConsentement: consentId, idPatient: patientId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async recordWithdrawal(
    manager: EntityManager,
    consentId: string,
    patientId: string,
    now: Date,
  ): Promise<void> {
    await manager
      .getRepository(Consent)
      .update(
        { idConsentement: consentId, idPatient: patientId },
        { dateFin: now },
      );
  }
}
