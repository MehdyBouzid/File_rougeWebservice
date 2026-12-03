import { getConsentState } from '../../../../src/features/consents/consent-validity';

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
