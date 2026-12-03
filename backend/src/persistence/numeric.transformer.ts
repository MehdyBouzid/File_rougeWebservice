import type { ValueTransformer } from 'typeorm';

// Le pilote pg lit NUMERIC en chaîne : le transformer expose des nombres au reste du code.
export const numericTransformer: ValueTransformer = {
  to: (value: number) => value,
  from: (value: string) => Number(value),
};
