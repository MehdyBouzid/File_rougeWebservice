import { types } from 'pg';
import {
  utcTimestampTransformer,
  utcTimestampTypes,
} from '../../../src/persistence/utc-timestamp';

describe('Convention UTC des TIMESTAMP sans fuseau', () => {
  describe('écriture (transformer)', () => {
    it('envoie la date en heure UTC, sans fuseau', () => {
      expect(
        utcTimestampTransformer.to(new Date('2026-12-01T20:30:00.123Z')),
      ).toBe('2026-12-01T20:30:00.123');
    });

    it('laisse passer l’absence de date, et la lecture déjà exacte', () => {
      const date = new Date('2026-12-01T20:30:00.123Z');

      expect(utcTimestampTransformer.to(null)).toBeNull();
      expect(utcTimestampTransformer.from(null)).toBeNull();
      expect(utcTimestampTransformer.from(date)).toBe(date);
    });
  });

  describe('lecture (parseur pg)', () => {
    const initialTimezone = process.env.TZ;
    const parseTimestamp = utcTimestampTypes.getTypeParser(
      types.builtins.TIMESTAMP,
    ) as (value: string) => Date;

    afterEach(() => {
      if (initialTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = initialTimezone;
    });

    // Le 2026-03-29 à 02:30 n'existe pas à Paris : c'est l'heure supprimée par le passage à
    // l'heure d'été. Le 2026-10-25 à 02:30 existe deux fois à Paris (passage à l'heure d'hiver).
    it.each([
      [
        'Europe/Paris',
        '2026-03-29 02:30:00.123456',
        '2026-03-29T02:30:00.123Z',
      ],
      ['Europe/Paris', '2026-10-25 02:30:00', '2026-10-25T02:30:00.000Z'],
      ['America/New_York', '2026-03-08 02:30:00', '2026-03-08T02:30:00.000Z'],
      ['Australia/Sydney', '2026-10-04 02:30:00', '2026-10-04T02:30:00.000Z'],
      ['UTC', '2026-12-01 20:30:00', '2026-12-01T20:30:00.000Z'],
    ])(
      'lit l’instant exact, y compris autour du changement d’heure (%s, %s)',
      (timezone, stored, expected) => {
        process.env.TZ = timezone;

        expect(parseTimestamp(stored).toISOString()).toBe(expected);
      },
    );

    it('garde le parseur de pg pour les autres types', () => {
      const parseInteger = utcTimestampTypes.getTypeParser(
        types.builtins.INT4,
      ) as (value: string) => number;

      expect(parseInteger('42')).toBe(42);
    });
  });
});
