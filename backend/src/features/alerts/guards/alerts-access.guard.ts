import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

// Contexte interne à remplir par la future authentification vérifiée, jamais par le body,
// la query ou les headers.
export interface AuthenticatedAlertsRequest extends Request {
  user: { caregiverId: string };
}

@Injectable()
export class AlertsAccessGuard implements CanActivate {
  /** Refuse toute requête (401) tant que l'authentification soignant n'est pas raccordée. */
  canActivate(context: ExecutionContext): boolean {
    // Refus systématique jusqu’au raccordement de JWT et du scope soignant.
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }
}
