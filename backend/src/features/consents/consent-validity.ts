import { type FindOptionsWhere, Raw } from 'typeorm';
import type { Patient } from '../patients/entities/patient.entity';
import type { Consent } from './entities/consent.entity';

export type ConsentState = 'ACTIF' | 'INACTIF';

// Un consentement est actif de `dateDebut` (incluse) à `dateFin` (exclue) ; sans début, il est inactif.
export function getConsentState(
  consent: Pick<Consent, 'dateDebut' | 'dateFin'>,
  now: Date,
): ConsentState {
  const active =
    consent.dateDebut !== null &&
    consent.dateDebut <= now &&
    (consent.dateFin === null || consent.dateFin > now);
  return active ? 'ACTIF' : 'INACTIF';
}

// Même règle, en filtre ORM. `Raw` reste nécessaire : TypeORM n'applique pas le transformer UTC
// aux opérateurs imbriqués (`Or`), et une comparaison avec une `Date` utiliserait l'heure du serveur.
// PostgreSQL convertit donc lui-même l'instant courant en UTC. Un début vide donne NULL : inactif.
export function activeConsent(now = new Date()): FindOptionsWhere<Consent> {
  const params = { consentNow: now.toISOString() };
  const utcNow = "(CAST(:consentNow AS timestamptz) AT TIME ZONE 'UTC')";
  return {
    dateDebut: Raw((column) => `${column} <= ${utcNow}`, params),
    dateFin: Raw(
      (column) => `(${column} IS NULL OR ${column} > ${utcNow})`,
      params,
    ),
  };
}

// Patients qu'un soignant peut consulter : il les suit (SUIVRE) et ce patient lui a donné un
// consentement actif. C'est la règle d'accès commune à toutes les lectures de données de santé.
export function patientsAccessibleTo(
  caregiverId: string,
  now = new Date(),
): FindOptionsWhere<Patient> {
  return {
    suivis: { idSoignant: caregiverId },
    consents: { idSoignant: caregiverId, ...activeConsent(now) },
  };
}
