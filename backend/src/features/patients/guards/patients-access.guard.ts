import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

// Contexte interne à remplir par la future authentification vérifiée.
// Il ne définit aucun claim JWT et ne provient jamais du body, des query ou des headers.
export interface AuthenticatedCaregiverRequest extends Request {
  user: { caregiverId: string };
}

@Injectable()
export class PatientsAccessGuard implements CanActivate {
  /** Refuse toute requête (401) tant que l'authentification soignant n'est pas raccordée. */
  canActivate(context: ExecutionContext): boolean {
    // Refus systématique, même avec un Bearer ou request.user déjà présent.
    // Avant toute ouverture : vérifier JWT, scope et rattachement au soignant.
    // Le Repository filtre déjà les patients par suivi et consentement actif.
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }
}
