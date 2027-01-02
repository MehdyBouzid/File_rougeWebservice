import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isUuid } from '../../../common/validation/validation.utils';
import { getConsentState } from '../consent-validity';
import { ConsentDto, type ConsentListDto } from '../dto/consent-response.dto';
import { ConsentsRepository } from '../repositories/consents.repository';

const CONSENT_NOT_FOUND = 'Consentement introuvable.';

@Injectable()
export class ConsentsService {
  constructor(
    private readonly consentsRepository: ConsentsRepository,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Liste les consentements du patient avec leur état (actif ou inactif) à l'instant courant ; un
   * identifiant invalide donne une liste vide.
   */
  async listMyConsents(patientId: string): Promise<ConsentListDto> {
    if (!isUuid(patientId)) {
      return { items: [] };
    }

    const consents = await this.consentsRepository.listForPatient(patientId);
    const now = new Date();
    const consentDtos: ConsentDto[] = [];
    for (const consent of consents) {
      const consentState = getConsentState(consent, now);
      consentDtos.push(new ConsentDto(consent, consentState));
    }
    return { items: consentDtos };
  }

  /**
   * Retire un consentement en fixant sa date de fin à maintenant ; un consentement déjà terminé
   * reste inchangé (idempotent). 404 si absent ou appartenant à un autre patient.
   */
  async withdrawConsent(patientId: string, consentId: string): Promise<void> {
    if (!isUuid(patientId) || !isUuid(consentId)) {
      throw new NotFoundException(CONSENT_NOT_FOUND);
    }

    // Le verrou évite que deux retraits concurrents remplacent la première date enregistrée.
    await this.dataSource.transaction(async (manager) => {
      const consent = await this.consentsRepository.findForPatientForUpdate(
        manager,
        consentId,
        patientId,
      );
      if (!consent) {
        throw new NotFoundException(CONSENT_NOT_FOUND);
      }

      const now = new Date();
      if (consent.dateFin !== null && consent.dateFin <= now) {
        return;
      }

      await this.consentsRepository.recordWithdrawal(
        manager,
        consentId,
        patientId,
        now,
      );
    });
  }
}
