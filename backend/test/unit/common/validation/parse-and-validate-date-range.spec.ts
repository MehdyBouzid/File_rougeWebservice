import { BadRequestException } from '@nestjs/common';
import { parseAndValidateDateRange } from '../../../../src/common/validation/validation.utils';

describe('parseAndValidateDateRange', () => {
  it('convertit les deux bornes en instants', () => {
    const range = parseAndValidateDateRange(
      '2026-01-01T00:00:00Z',
      '2026-01-02T02:00:00+02:00',
    );
    expect(range.start?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(range.end?.toISOString()).toBe('2026-01-02T00:00:00.000Z');
  });

  it('accepte des bornes égales', () => {
    const range = parseAndValidateDateRange(
      '2026-01-01T00:00:00Z',
      '2026-01-01T00:00:00Z',
    );
    expect(range.start?.getTime()).toBe(range.end?.getTime());
  });

  it('compare des instants et non des textes, quel que soit le fuseau', () => {
    expect(() =>
      parseAndValidateDateRange(
        '2026-01-01T01:00:00+02:00',
        '2025-12-31T23:30:00Z',
      ),
    ).not.toThrow();
    expect(() =>
      parseAndValidateDateRange(
        '2026-01-01T00:00:00Z',
        '2026-01-01T00:30:00+02:00',
      ),
    ).toThrow(BadRequestException);
  });

  it('refuse un début postérieur à la fin avec un message explicite', () => {
    expect(() =>
      parseAndValidateDateRange('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z'),
    ).toThrow(
      'La date de début doit être antérieure ou égale à la date de fin.',
    );
  });

  it('accepte une seule borne sans exiger l’autre', () => {
    const onlyStart = parseAndValidateDateRange('2026-01-01T00:00:00Z');
    expect(onlyStart.start?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(onlyStart.end).toBeUndefined();

    const onlyEnd = parseAndValidateDateRange(
      undefined,
      '2026-01-01T00:00:00Z',
    );
    expect(onlyEnd.start).toBeUndefined();
    expect(onlyEnd.end?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('renvoie un intervalle vide sans borne', () => {
    expect(parseAndValidateDateRange()).toEqual({
      start: undefined,
      end: undefined,
    });
  });

  it('traite une borne vide comme absente', () => {
    expect(parseAndValidateDateRange('', '')).toEqual({
      start: undefined,
      end: undefined,
    });
  });

  it('refuse un début illisible en le nommant', () => {
    expect(() => parseAndValidateDateRange('pas-une-date')).toThrow(
      new BadRequestException('Paramètre startDate invalide.'),
    );
  });

  it('refuse une fin illisible en la nommant', () => {
    expect(() =>
      parseAndValidateDateRange('2026-01-01T00:00:00Z', 'pas-une-date'),
    ).toThrow(new BadRequestException('Paramètre endDate invalide.'));
  });

  it('signale le début invalide avant la fin invalide', () => {
    expect(() => parseAndValidateDateRange('x', 'y')).toThrow(
      'Paramètre startDate invalide.',
    );
  });
});
