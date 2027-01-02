import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import type { CryptoKey, JWTVerifyGetKey } from 'jose';

// Clés RS256 générées au démarrage des tests : la privée signe les jetons de test, la publique est
// fournie à l'API sous forme de JWKS. Aucune clé n'est écrite sur disque.
const KEY_ID = 'integration-test-key';
const keyPairPromise = generateKeyPair('RS256');

export interface TestTokenClaims {
  sub: string;
  scopes: string;
  /** Audience attendue par l'API par défaut. */
  aud?: string;
  /** Expiration (secondes depuis 1970 ou durée jose), 5 minutes par défaut. */
  exp?: number | string;
  iss?: string;
}

/** Signe un jeton de test ; `key` permet de simuler une signature par une autre clé. */
export async function signTestToken(
  claims: TestTokenClaims,
  key?: CryptoKey,
): Promise<string> {
  const keyPair = await keyPairPromise;
  return new SignJWT({ scope: claims.scopes })
    .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
    .setSubject(claims.sub)
    .setIssuer(claims.iss ?? String(process.env.AUTH_JWT_ISSUER))
    .setAudience(claims.aud ?? String(process.env.AUTH_JWT_AUDIENCE))
    .setExpirationTime(claims.exp ?? '5m')
    .sign(key ?? keyPair.privateKey);
}

/** JWKS local ne contenant que la clé publique de test. */
export async function createTestKeyResolver(): Promise<JWTVerifyGetKey> {
  const keyPair = await keyPairPromise;
  const publicJwk = await exportJWK(keyPair.publicKey);
  publicJwk.kid = KEY_ID;
  return createLocalJWKSet({ keys: [publicJwk] });
}
