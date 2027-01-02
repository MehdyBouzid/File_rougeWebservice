import type { Request } from 'express';

/** Requête d'un soignant authentifié : `request.user` est posé par AuthJwtGuard, jamais par le client. */
export interface AuthenticatedCaregiverRequest extends Request {
  user: { caregiverId: string };
}

/** Requête d'un patient ou d'une montre authentifiés, rattachés à un seul patient. */
export interface AuthenticatedPatientRequest extends Request {
  user: { patientId: string };
}

/** Identité métier que AuthJwtGuard peut poser sur `request.user`. */
export type AuthenticatedUser =
  AuthenticatedCaregiverRequest['user'] | AuthenticatedPatientRequest['user'];
