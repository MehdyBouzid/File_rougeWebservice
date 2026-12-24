import type { Request } from 'express';

// Requête authentifiée d'un soignant : `request.user` est posé par le Guard JWT, jamais par le client.
export interface AuthenticatedCaregiverRequest extends Request {
  user: { caregiverId: string };
}

// Requête authentifiée d'un patient ou d'une montre, rattachés à un seul patient.
export interface AuthenticatedPatientRequest extends Request {
  user: { patientId: string };
}
