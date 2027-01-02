import { Logger } from '@nestjs/common';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { CryptoKey, JWK } from 'jose';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { createRemoteKeyResolver } from '../../../../src/features/auth-jwt/config/auth-jwt-key-resolver';
import { AuthJwtConfig } from '../../../../src/features/auth-jwt/config/auth-jwt.config';
import { JwtVerifierService } from '../../../../src/features/auth-jwt/services/jwt-verifier.service';

// L'API est un Resource Server dans tout environnement : ses clés viennent du JWKS configuré.
describe('Resource Server : source des clés', () => {
  let server: Server;
  let jwksUrl: string;
  let privateKey: CryptoKey;
  let jwksRequestCount = 0;

  beforeAll(async () => {
    const keyPair = await generateKeyPair('RS256');
    privateKey = keyPair.privateKey;
    const publicJwk: JWK = await exportJWK(keyPair.publicKey);
    publicJwk.kid = 'external-key';
    server = createServer((_request, response) => {
      jwksRequestCount += 1;
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ keys: [publicJwk] }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Serveur JWKS de test sans port TCP.');
    }
    jwksUrl = `http://127.0.0.1:${address.port}/jwks.json`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Construit le vérificateur tel que l'application le ferait pour cette valeur de NODE_ENV. */
  function createVerifier(
    nodeEnvironment: string | undefined,
  ): JwtVerifierService {
    const environment: NodeJS.ProcessEnv = {
      AUTH_JWT_ISSUER: 'https://issuer.test',
      AUTH_JWT_AUDIENCE: 'api-test',
      AUTH_JWT_JWKS_URL: jwksUrl,
    };
    if (nodeEnvironment !== undefined) {
      environment.NODE_ENV = nodeEnvironment;
    }
    const config = new AuthJwtConfig(environment);
    return new JwtVerifierService(config, createRemoteKeyResolver(config));
  }

  /** Signe un jeton soignant valide avec la clé de l'émetteur externe ou la clé donnée. */
  function signToken(signingKey: CryptoKey): Promise<string> {
    return new SignJWT({ scope: 'soignant' })
      .setProtectedHeader({ alg: 'RS256', kid: 'external-key' })
      .setSubject('dev-soignant')
      .setIssuer('https://issuer.test')
      .setAudience('api-test')
      .setExpirationTime('5m')
      .sign(signingKey);
  }

  it.each(['development', 'test', undefined])(
    'NODE_ENV %s : accepte le jeton de l’émetteur externe sans rien signer ni générer',
    async (nodeEnvironment) => {
      const token = await signToken(privateKey);
      const signSpy = jest.spyOn(globalThis.crypto.subtle, 'sign');
      const generateKeySpy = jest.spyOn(
        globalThis.crypto.subtle,
        'generateKey',
      );
      const requestCountBefore = jwksRequestCount;

      const verifiedToken =
        await createVerifier(nodeEnvironment).verifyToken(token);

      expect(verifiedToken).toEqual({
        subject: 'dev-soignant',
        scope: 'soignant',
      });
      expect(jwksRequestCount).toBe(requestCountBefore + 1);
      expect(signSpy).not.toHaveBeenCalled();
      expect(generateKeySpy).not.toHaveBeenCalled();
    },
  );

  it('en développement, refuse un jeton signé par une clé absente du JWKS', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const foreignKeyPair = await generateKeyPair('RS256');
    const foreignToken = await signToken(foreignKeyPair.privateKey);

    await expect(
      createVerifier('development').verifyToken(foreignToken),
    ).rejects.toThrow('Authentification requise.');
  });
});
