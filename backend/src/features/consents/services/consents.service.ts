import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isUuid } from '../../../common/validation/validation.utils';
import { getConsentState } from '../consent-validity';
import { ConsentDto, type ConsentListDto } from '../dto/consent-response.dto';
import { ConsentsRepository } from '../repositories/consents.repository';

@Injectable()
export class ConsentsService {
  constructor(
    private readonly consentsRepository: ConsentsRepository,
    private readonly dataSource: DataSource,
  ) {}

  async listMyConsents(patientId: string): Promise<ConsentListDto> {
    if (!isUuid(patientId)) return { items: [] };

    const consents = await this.consentsRepository.listForPatient(patientId);
    const now = new Date();
    return {
      items: consents.map(
        (consent) => new ConsentDto(consent, getConsentState(consent, now)),
      ),
    };
  }

  async withdrawConsent(patientId: string, consentId: string): Promise<void> {
    if (!isUuid(patientId) || !isUuid(consentId)) {
      throw new NotFoundException('Consentement introuvable.');
    }

    // Le verrou évite que deux retraits concurrents remplacent la première date enregistrée.
    await this.dataSource.transaction(async (manager) => {
      const consent = await this.consentsRepository.findForPatientForUpdate(
        manager,
        consentId,
        patientId,
      );
      if (!consent) throw new NotFoundException('Consentement introuvable.');

      const now = new Date();
      if (consent.dateFin !== null && consent.dateFin <= now) return;

      await this.consentsRepository.recordWithdrawal(
        manager,
        consentId,
        patientId,
        now,
      );
    });
  }
}
