import { errors } from 'jose';

/** Résume une erreur pour les journaux par son code jose ou son nom de classe, sans message, pile, jeton ni sub. */
export function describeErrorForLog(error: unknown): string {
  if (error instanceof errors.JOSEError) {
    return error.code;
  }
  if (error instanceof Error) {
    return error.constructor.name;
  }
  return 'valeur non Error';
}
