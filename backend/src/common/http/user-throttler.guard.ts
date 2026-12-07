import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

interface RequestWithUser extends Request {
  user?: {
    caregiverId?: string;
    patientId?: string;
    sub?: string;
  };
}

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const request = req as unknown as RequestWithUser;
    const userId =
      request.user?.caregiverId ?? request.user?.patientId ?? request.user?.sub;

    if (userId) {
      return `user:${userId}`;
    }

    const ip = request.ip || request.socket?.remoteAddress || 'unknown';
    return `ip:${ip}`;
  }
}
