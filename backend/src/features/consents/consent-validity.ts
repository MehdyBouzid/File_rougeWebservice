import { type FindOptionsWhere, Raw } from 'typeorm';
import type { Patient } from '../patients/entities/patient.entity';
import type { Consent } from './entities/consent.entity';

export type ConsentState = 'ACTIF' | 'INACTIF';

/**
 * Calcule l'état d'un consentement : actif de `dateDebut` (incluse) à `dateFin` (exclue), inactif
 * sans début.
 */
export function getConsentState(
  consent: Pick<Consent, 'dateDebut' | 'dateFin'>,
  now: Date,
): ConsentState {
  const isActive =
    consent.dateDebut !== null &&
    consent.dateDebut <= now &&
    (consent.dateFin === null || consent.dateFin > now);
  if (isActive) {
    return 'ACTIF';
  }
  return 'INACTIF';
}

/**
 * Construit le filtre ORM des consentements actifs, selon la même règle que `getConsentState`.
 * `Raw` reste nécessaire : TypeORM n'applique pas le transformer UTC aux opérateurs imbriqués (`Or`),
 * et une comparaison avec une `Date` utiliserait l'heure du serveur. PostgreSQL convertit donc lui-même
 * l'instant courant en UTC. Un début vide donne NULL : inactif.
 */
export function activeConsent(now?: Date): FindOptionsWhere<Consent> {
  let referenceDate = new Date();
  if (now !== undefined) {
    referenceDate = now;
  }
  const sqlParameters = { consentNow: referenceDate.toISOString() };
  const utcNow = "(CAST(:consentNow AS timestamptz) AT TIME ZONE 'UTC')";
  return {
    dateDebut: Raw((column) => {
      return `${column} <= ${utcNow}`;
    }, sqlParameters),
    dateFin: Raw((column) => {
      return `(${column} IS NULL OR ${column} > ${utcNow})`;
    }, sqlParameters),
  };
}

/**
 * Construit le filtre des patients qu'un soignant peut consulter : il les suit (SUIVRE) et le patient
 * lui a donné un consentement actif. Règle d'accès commune à toutes les lectures de données de santé.
 */
export function patientsAccessibleTo(
  caregiverId: string,
  now?: Date,
): FindOptionsWhere<Patient> {
  let referenceDate = new Date();
  if (now !== undefined) {
    referenceDate = now;
  }
  const consentFilter = activeConsent(referenceDate);
  consentFilter.idSoignant = caregiverId;
  return {
    suivis: { idSoignant: caregiverId },
    consents: consentFilter,
  };
}
