import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { verifyBearerJwt } from '../../../common/auth/jwt-verifier.util';

export interface AuthenticatedMeasurementsRequest extends Request {
  user: { caregiverId: string };
}

@Injectable()
export class MeasurementsAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedMeasurementsRequest>();
    const response = http.getResponse<Response>();

    const requiredScope = request.method === 'POST' ? 'montre' : 'soignant';
    const payload = verifyBearerJwt(request, response, requiredScope);

    if (requiredScope === 'soignant') {
      const caregiverId = payload.caregiverId ?? payload.sub;
      if (!caregiverId) {
        response.setHeader('WWW-Authenticate', 'Bearer');
        throw new UnauthorizedException(
          'Identifiant soignant absent du jeton.',
        );
      }
      request.user = { caregiverId };
    }

    return true;
  }
}
