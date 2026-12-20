import type { FindOptionsWhere } from 'typeorm';
import {
  getConsentState,
  patientsAccessibleTo,
} from '../../../../src/features/consents/consent-validity';
import type { Consent } from '../../../../src/features/consents/entities/consent.entity';

describe('Validité du consentement', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const past = new Date('2026-12-01T09:00:00Z');
  const future = new Date('2026-12-01T11:00:00Z');

  it.each([
    [past, null, 'ACTIF'],
    [past, future, 'ACTIF'],
    [now, future, 'ACTIF'],
    [null, null, 'INACTIF'],
    [null, future, 'INACTIF'],
    [future, null, 'INACTIF'],
    [past, past, 'INACTIF'],
    [past, now, 'INACTIF'],
  ] as const)('début %s, fin %s → %s', (dateDebut, dateFin, expected) => {
    expect(getConsentState({ dateDebut, dateFin }, now)).toBe(expected);
  });
});

describe('Filtre des patients accessibles à un soignant', () => {
  const caregiverId = '11111111-1111-4111-8111-111111111111';

  /**
   * Vérifie la structure du filtre construit, sans requête : aucune preuve d'exécution PostgreSQL.
   */
  it('lie le suivi et le consentement actif au même soignant, sans fixer le patient', () => {
    const filter = patientsAccessibleTo(
      caregiverId,
      new Date('2026-12-01T10:00:00Z'),
    );

    expect(filter.suivis).toEqual({ idSoignant: caregiverId });
    const consentFilter = filter.consents as FindOptionsWhere<Consent>;
    expect(consentFilter.idSoignant).toBe(caregiverId);
    expect(consentFilter.dateDebut).toBeDefined();
    expect(consentFilter.dateFin).toBeDefined();
    expect(consentFilter).not.toHaveProperty('idPatient');
    expect(filter).not.toHaveProperty('idPatient');
  });
});
