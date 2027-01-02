import { createRemoteJWKSet } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import type { AuthJwtConfig } from './auth-jwt.config';

// Délais validés du JWKS distant, en millisecondes, fixés ici pour ne pas suivre les défauts de jose.
const JWKS_TIMEOUT_MS = 5000;
const JWKS_COOLDOWN_MS = 30000;
const JWKS_CACHE_MAX_AGE_MS = 600000;

/**
 * Construit l'unique source des clés publiques, quel que soit l'environnement : le JWKS de l'émetteur,
 * lu à la demande puis mis en cache.
 */
export function createRemoteKeyResolver(
  config: AuthJwtConfig,
): JWTVerifyGetKey {
  return createRemoteJWKSet(config.jwksUrl, {
    timeoutDuration: JWKS_TIMEOUT_MS,
    cooldownDuration: JWKS_COOLDOWN_MS,
    cacheMaxAge: JWKS_CACHE_MAX_AGE_MS,
  });
}
