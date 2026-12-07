import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { verifyBearerJwt } from '../../../common/auth/jwt-verifier.util';

export interface AuthenticatedPatientRequest extends Request {
  user: { patientId: string };
}

@Injectable()
export class ConsentsAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedPatientRequest>();
    const response = http.getResponse<Response>();

    const payload = verifyBearerJwt(request, response, 'patient');
    const patientId = payload.patientId ?? payload.sub;
    if (!patientId) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Identifiant patient absent du jeton.');
    }

    request.user = { patientId };
    return true;
  }
}
