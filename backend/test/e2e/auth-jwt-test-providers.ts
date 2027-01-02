import type { Provider } from '@nestjs/common';
import { createLocalJWKSet } from 'jose';
import { AuthJwtConfig } from '../../src/features/auth-jwt/config/auth-jwt.config';
import { AUTH_JWT_KEY_RESOLVER } from '../../src/features/auth-jwt/constants/auth-jwt.tokens';
import { AuthIdentityService } from '../../src/features/auth-jwt/services/auth-identity.service';
import { JwtVerifierService } from '../../src/features/auth-jwt/services/jwt-verifier.service';

/**
 * Fournit au vrai AuthJwtGuard un vrai vérificateur sans aucune clé, pour que tout jeton soit refusé.
 * La résolution d'identité, jamais atteinte sans jeton valide, est un double.
 */
export function createRefusingAuthProviders(): Provider[] {
  return [
    JwtVerifierService,
    { provide: AuthIdentityService, useValue: {} },
    {
      provide: AuthJwtConfig,
      useValue: {
        issuer: 'https://issuer.example.test',
        audience: 'veillo-api',
      },
    },
    {
      provide: AUTH_JWT_KEY_RESOLVER,
      useValue: createLocalJWKSet({ keys: [] }),
    },
  ];
}
