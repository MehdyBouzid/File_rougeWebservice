import {
  Between,
  type FindOperator,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';

/**
 * Construit le filtre de période, bornes incluses. Une borne absente laisse la période ouverte ;
 * sans aucune borne, le filtre est ignoré par TypeORM.
 */
export function periodBetween(
  start?: Date,
  end?: Date,
): FindOperator<Date> | undefined {
  if (start && end) return Between(start, end);
  if (start) return MoreThanOrEqual(start);
  if (end) return LessThanOrEqual(end);
  return undefined;
}
