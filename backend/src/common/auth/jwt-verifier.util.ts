import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';

export interface VerifiedJwtPayload {
  sub?: string;
  scope?: string;
  scopes?: string[];
  caregiverId?: string;
  patientId?: string;
  exp?: number;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padding), 'base64');
}

export function verifyBearerJwt(
  request: Request,
  response: Response,
  requiredScope: string,
): VerifiedJwtPayload {
  const authHeader = request.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Authentification requise.');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Jeton invalide.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const expectedSig = createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = base64UrlDecode(signatureB64);
  } catch {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Jeton invalide.');
  }

  if (
    expectedSig.length !== actualSig.length ||
    !timingSafeEqual(expectedSig, actualSig)
  ) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Signature du jeton invalide.');
  }

  let payload: VerifiedJwtPayload;
  try {
    payload = JSON.parse(
      base64UrlDecode(payloadB64).toString('utf8'),
    ) as VerifiedJwtPayload;
  } catch {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Payload du jeton invalide.');
  }

  if (typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Jeton expiré.');
  }

  const grantedScopes = Array.isArray(payload.scopes)
    ? payload.scopes
    : typeof payload.scope === 'string'
      ? payload.scope.split(/\s+/).filter(Boolean)
      : [];

  if (!grantedScopes.includes(requiredScope)) {
    throw new ForbiddenException('Scope insuffisant.');
  }

  return payload;
}
