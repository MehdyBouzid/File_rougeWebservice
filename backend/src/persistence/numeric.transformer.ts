import type { ValueTransformer } from 'typeorm';

/**
 * Transformer des colonnes NUMERIC : le pilote `pg` les lit en chaîne, le reste du code manipule
 * des nombres.
 */
export const numericTransformer: ValueTransformer = {
  to: (value: number) => value,
  from: (value: string) => Number(value),
};
