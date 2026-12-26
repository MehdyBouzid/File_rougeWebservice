import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

// Contexte interne à remplir par la future authentification vérifiée, jamais par le body,
// la query ou les headers. Seule la consultation lit `caregiverId` ; l’ingestion n’en dépend pas.
export interface AuthenticatedMeasurementsRequest extends Request {
  user: { caregiverId: string };
}

@Injectable()
export class MeasurementsAccessGuard implements CanActivate {
  /**
   * Refuse toute requête (401) tant que l'authentification (montre et soignant) n'est pas
   * raccordée.
   */
  canActivate(context: ExecutionContext): boolean {
    // Refus systématique jusqu’au raccordement de JWT : scope montre pour l’ingestion,
    // scope soignant pour la consultation, puis rattachement de l’émetteur au patient.
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }
}
