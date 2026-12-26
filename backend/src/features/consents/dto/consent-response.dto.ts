import type { ConsentState } from '../consent-validity';
import type { ConsentWithCaregiver } from '../repositories/consents.repository';

// Identité minimale : ni e-mail, ni spécialité, ni relations du soignant.
export class ConsentCaregiverDto {
  readonly soignantId: string;
  readonly nom: string | null;
  readonly prenom: string | null;

  constructor(caregiver: ConsentWithCaregiver['soignant']) {
    this.soignantId = caregiver.idSoignant;
    this.nom = caregiver.nom;
    this.prenom = caregiver.prenom;
  }
}

export class ConsentDto {
  readonly consentId: string;
  readonly soignant: ConsentCaregiverDto;
  readonly dateDebut: string | null;
  readonly dateFin: string | null;
  readonly etat: ConsentState;

  constructor(consent: ConsentWithCaregiver, etat: ConsentState) {
    this.consentId = consent.idConsentement;
    this.soignant = new ConsentCaregiverDto(consent.soignant);
    this.dateDebut = null;
    if (consent.dateDebut !== null) {
      this.dateDebut = consent.dateDebut.toISOString();
    }
    this.dateFin = null;
    if (consent.dateFin !== null) {
      this.dateFin = consent.dateFin.toISOString();
    }
    this.etat = etat;
  }
}

export interface ConsentListDto {
  items: ConsentDto[];
}
