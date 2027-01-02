import { BadRequestException } from '@nestjs/common';
import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RFC3339_DATE_TIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

/** Indique si la chaîne a la forme d'un UUID. */
export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Indique si la valeur est une date-heure RFC 3339 avec fuseau, dont le jour existe au calendrier.
 */
export function isValidRfc3339DateTime(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const match = RFC3339_DATE_TIME_REGEX.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  // PostgreSQL ne connaît pas l'année zéro.
  if (year < 1) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;

  // Vérifie que le jour existe réellement dans le mois (ex. rejette 2026-02-30).
  // Date.UTC lirait les années 0 à 99 comme 1900 à 1999.
  const calendarCheck = new Date(0);
  calendarCheck.setUTCFullYear(year, month - 1, day);
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return false;
  }

  return !Number.isNaN(Date.parse(value));
}

/** Décorateur class-validator qui exige une date-heure RFC 3339 valide avec fuseau horaire. */
export function IsRfc3339DateTime(
  validationOptions?: ValidationOptions,
): (object: object, propertyName: string) => void {
  return (object: object, propertyName: string): void => {
    registerDecorator({
      name: 'isRfc3339DateTime',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return isValidRfc3339DateTime(value);
        },
        defaultMessage(args: ValidationArguments): string {
          return `${args.property} doit être une date RFC 3339 valide avec fuseau horaire.`;
        },
      },
    });
  };
}

/**
 * Convertit en entier une chaîne de query composée uniquement de chiffres. Toute autre valeur reste
 * inchangée pour que `@IsInt` la refuse.
 */
export function toStrictQueryInt(transformParams: { value: unknown }): unknown {
  const value = transformParams.value;
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return value;
}

/**
 * Convertit les dates de période en `Date` et refuse (400) une date invalide ou un début postérieur
 * à la fin.
 */
export function parseAndValidateDateRange(
  startDate?: string,
  endDate?: string,
): { start?: Date; end?: Date } {
  let start: Date | undefined;
  if (startDate) {
    start = new Date(startDate);
  }
  let end: Date | undefined;
  if (endDate) {
    end = new Date(endDate);
  }

  if (start && Number.isNaN(start.getTime())) {
    throw new BadRequestException('Paramètre startDate invalide.');
  }
  if (end && Number.isNaN(end.getTime())) {
    throw new BadRequestException('Paramètre endDate invalide.');
  }
  if (start && end && start.getTime() > end.getTime()) {
    throw new BadRequestException(
      'La date de début doit être antérieure ou égale à la date de fin.',
    );
  }

  return { start: start, end: end };
}
