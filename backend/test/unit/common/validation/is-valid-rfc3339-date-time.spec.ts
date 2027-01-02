import { isValidRfc3339DateTime } from '../../../../src/common/validation/validation.utils';

describe('isValidRfc3339DateTime', () => {
  it.each([
    '2026-01-01T00:00:00Z',
    '2026-12-31T23:59:59Z',
    '2026-01-01T00:00:00+00:00',
    '2026-01-01T12:30:00+02:00',
    '2026-01-01T12:30:00-05:00',
    '2026-01-01T00:00:00+14:00',
    '2026-01-01T00:00:00.123Z',
    '2026-01-01T00:00:00.123456789012Z',
    '2024-02-29T00:00:00Z',
    '0066-12-31T08:38:49.9+09:32',
  ])('accepte la date-heure valide %s', (value) => {
    expect(isValidRfc3339DateTime(value)).toBe(true);
  });

  it.each([
    ['sans fuseau horaire', '2026-01-01T00:00:00'],
    ['date seule', '2026-01-01'],
    ['séparateur T en minuscule', '2026-01-01t00:00:00Z'],
    ['fuseau z en minuscule', '2026-01-01T00:00:00z'],
    ['espace à la place de T', '2026-01-01 00:00:00Z'],
    ['fraction de seconde vide', '2026-01-01T00:00:00.Z'],
    ['espace en début de chaîne', ' 2026-01-01T00:00:00Z'],
    ['chaîne vide', ''],
    ['chaîne d’espaces', '   '],
  ])('refuse un format incorrect : %s', (_label, value) => {
    expect(isValidRfc3339DateTime(value)).toBe(false);
  });

  it.each([
    ['heure 24:00', '2026-01-01T24:00:00Z'],
    ['minute 60', '2026-01-01T00:60:00Z'],
    ['seconde 60', '2026-01-01T00:00:60Z'],
    ['mois 13', '2026-13-01T00:00:00Z'],
    ['mois 00', '2026-00-01T00:00:00Z'],
    ['jour 00', '2026-01-00T00:00:00Z'],
    ['jour 32', '2026-01-32T00:00:00Z'],
    ['30 février', '2026-02-30T00:00:00Z'],
    ['29 février d’une année non bissextile', '2026-02-29T00:00:00Z'],
    ['31 avril', '2026-04-31T00:00:00Z'],
    ['année zéro', '0000-01-01T00:00:00Z'],
  ])(
    'refuse une valeur calendaire ou horaire hors limites : %s',
    (_label, value) => {
      expect(isValidRfc3339DateTime(value)).toBe(false);
    },
  );

  it.each([
    ['décalage +99:99', '2026-01-01T00:00:00+99:99'],
    ['décalage +24:00', '2026-01-01T00:00:00+24:00'],
    ['minutes de décalage 60', '2026-01-01T00:00:00+00:60'],
  ])('refuse un fuseau hors limites : %s', (_label, value) => {
    expect(isValidRfc3339DateTime(value)).toBe(false);
  });

  it.each([undefined, null, 123, 1767225600000, {}, [], true, new Date()])(
    'refuse une valeur qui n’est pas une chaîne (%p)',
    (value) => {
      expect(isValidRfc3339DateTime(value)).toBe(false);
    },
  );
});
