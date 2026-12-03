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
    this.dateDebut = consent.dateDebut?.toISOString() ?? null;
    this.dateFin = consent.dateFin?.toISOString() ?? null;
    this.etat = etat;
  }
}

export interface ConsentListDto {
  items: ConsentDto[];
}
