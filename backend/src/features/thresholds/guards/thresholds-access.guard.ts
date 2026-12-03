import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface AuthenticatedThresholdRequest extends Request {
  user: { caregiverId: string };
}

@Injectable()
export class ThresholdsAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    // Garder les routes fermées jusqu’au raccordement de JWT et du cache HTTP d’Elamine.
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }
}
