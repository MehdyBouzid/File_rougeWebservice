import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

// Contexte interne à alimenter uniquement après vérification de l’identité du patient.
export interface AuthenticatedPatientRequest extends Request {
  user: { patientId: string };
}

@Injectable()
export class ConsentsAccessGuard implements CanActivate {
  /** Refuse toute requête (401) tant que l'authentification patient n'est pas raccordée. */
  canActivate(context: ExecutionContext): boolean {
    // Refus systématique jusqu’au raccordement de JWT, du scope patient et de son identité métier.
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }
}
