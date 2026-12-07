import { periodBetween } from '../../../src/persistence/period-filter';

describe('periodBetween', () => {
  const start = new Date('2026-11-01T00:00:00Z');
  const end = new Date('2026-11-30T00:00:00Z');

  it.each([
    ['deux bornes', start, end, 'between'],
    ['début seul', start, undefined, 'moreThanOrEqual'],
    ['fin seule', undefined, end, 'lessThanOrEqual'],
  ])('construit le filtre pour : %s', (_label, from, to, type) => {
    expect(periodBetween(from, to)?.type).toBe(type);
  });

  it('ne filtre pas sans borne', () => {
    expect(periodBetween()).toBeUndefined();
  });
});
