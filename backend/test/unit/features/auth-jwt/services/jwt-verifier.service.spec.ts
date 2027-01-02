import { Logger, UnauthorizedException } from '@nestjs/common';
import {
  SignJWT,
  createLocalJWKSet,
  errors,
  exportJWK,
  generateKeyPair,
} from 'jose';
import type { JWTVerifyGetKey, JWK, CryptoKey } from 'jose';
import { AuthJwtConfig } from '../../../../../src/features/auth-jwt/config/auth-jwt.config';
import { INVALID_TOKEN_MESSAGE } from '../../../../../src/features/auth-jwt/constants/auth-jwt.errors';
import { JwtVerifierService } from '../../../../../src/features/auth-jwt/services/jwt-verifier.service';

const ISSUER = 'https://issuer.test';
const AUDIENCE = 'api-test';
const KEY_ID = 'test-key';

describe('JwtVerifierService', () => {
  let privateKey: CryptoKey;
  let otherPrivateKey: CryptoKey;
  let keyResolver: JWTVerifyGetKey;
  let service: JwtVerifierService;

  const config = new AuthJwtConfig({
    AUTH_JWT_ISSUER: ISSUER,
    AUTH_JWT_AUDIENCE: AUDIENCE,
    AUTH_JWT_JWKS_URL: 'https://issuer.test/jwks.json',
  });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeAll(async () => {
    const keyPair = await generateKeyPair('RS256');
    const otherKeyPair = await generateKeyPair('RS256');
    privateKey = keyPair.privateKey;
    otherPrivateKey = otherKeyPair.privateKey;
    const publicJwk: JWK = await exportJWK(keyPair.publicKey);
    publicJwk.kid = KEY_ID;
    publicJwk.alg = 'RS256';
    keyResolver = createLocalJWKSet({ keys: [publicJwk] });
    service = new JwtVerifierService(config, keyResolver);
  });

  /** Construit un jeton signé RS256 avec des claims valides, que chaque test peut ajuster. */
  async function signToken(
    claims: Record<string, unknown>,
    overrides: {
      key?: CryptoKey;
      kid?: string;
      issuer?: string | null;
      audience?: string | null;
      subject?: string | null;
      expiration?: string | null;
      notBefore?: string;
    },
  ): Promise<string> {
    let key = privateKey;
    if (overrides.key !== undefined) {
      key = overrides.key;
    }
    let kid = KEY_ID;
    if (overrides.kid !== undefined) {
      kid = overrides.kid;
    }
    const jwt = new SignJWT(claims).setProtectedHeader({
      alg: 'RS256',
      kid: kid,
    });
    jwt.setIssuedAt();
    if (overrides.issuer === undefined) {
      jwt.setIssuer(ISSUER);
    } else if (overrides.issuer !== null) {
      jwt.setIssuer(overrides.issuer);
    }
    if (overrides.audience === undefined) {
      jwt.setAudience(AUDIENCE);
    } else if (overrides.audience !== null) {
      jwt.setAudience(overrides.audience);
    }
    if (overrides.subject === undefined) {
      jwt.setSubject('sub-1');
    } else if (overrides.subject !== null) {
      jwt.setSubject(overrides.subject);
    }
    if (overrides.expiration === undefined) {
      jwt.setExpirationTime('5m');
    } else if (overrides.expiration !== null) {
      jwt.setExpirationTime(overrides.expiration);
    }
    if (overrides.notBefore !== undefined) {
      jwt.setNotBefore(overrides.notBefore);
    }
    return jwt.sign(key);
  }

  /** Vérifie que le jeton est refusé en 401 avec le message unique. */
  async function expectRejected(token: string): Promise<void> {
    let thrown: unknown = null;
    try {
      await service.verifyToken(token);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(UnauthorizedException);
    const exception = thrown as UnauthorizedException;
    expect(exception.getStatus()).toBe(401);
    expect(exception.message).toBe(INVALID_TOKEN_MESSAGE);
  }

  /** Encode un objet en segment base64url pour fabriquer un jeton à la main. */
  function encodeSegment(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }

  describe('jeton valide', () => {
    const scopes = ['montre', 'patient', 'soignant'];
    for (const scope of scopes) {
      it(`accepte le scope ${scope}`, async () => {
        const token = await signToken({ scope: scope }, {});
        const verified = await service.verifyToken(token);
        expect(verified).toEqual({ subject: 'sub-1', scope: scope });
      });
    }
  });

  describe('claims standards', () => {
    it('refuse un jeton expiré', async () => {
      const token = await signToken(
        { scope: 'patient' },
        { expiration: '-10s' },
      );
      await expectRejected(token);
    });

    it('refuse un jeton dont nbf est dans le futur', async () => {
      const token = await signToken({ scope: 'patient' }, { notBefore: '10m' });
      await expectRejected(token);
    });

    it('refuse un mauvais émetteur', async () => {
      const token = await signToken(
        { scope: 'patient' },
        { issuer: 'https://autre.test' },
      );
      await expectRejected(token);
    });

    it('refuse une mauvaise audience', async () => {
      const token = await signToken(
        { scope: 'patient' },
        { audience: 'autre-api' },
      );
      await expectRejected(token);
    });

    it('refuse un jeton sans iss', async () => {
      const token = await signToken({ scope: 'patient' }, { issuer: null });
      await expectRejected(token);
    });

    it('refuse un jeton sans aud', async () => {
      const token = await signToken({ scope: 'patient' }, { audience: null });
      await expectRejected(token);
    });

    it('refuse un jeton sans exp', async () => {
      const token = await signToken({ scope: 'patient' }, { expiration: null });
      await expectRejected(token);
    });

    it('refuse un jeton sans sub', async () => {
      const token = await signToken({ scope: 'patient' }, { subject: null });
      await expectRejected(token);
    });

    it('refuse un sub vide', async () => {
      const token = await signToken({ scope: 'patient' }, { subject: '' });
      await expectRejected(token);
    });
  });

  describe('sub non exploitable', () => {
    const invalidSubjects: unknown[] = ['   ', 42, null, ['sub-1']];
    for (const invalidSubject of invalidSubjects) {
      it(`refuse le sub ${JSON.stringify(invalidSubject)}`, async () => {
        const token = await signToken(
          { scope: 'patient', sub: invalidSubject },
          { subject: null },
        );
        await expectRejected(token);
      });
    }
  });

  describe('signature et algorithme', () => {
    it('refuse une signature falsifiée', async () => {
      const token = await signToken({ scope: 'patient' }, {});
      const segments = token.split('.');
      const forgedPayload = encodeSegment({
        iss: ISSUER,
        aud: AUDIENCE,
        sub: 'attaquant',
        scope: 'soignant',
        exp: Math.floor(Date.now() / 1000) + 300,
      });
      await expectRejected(
        segments[0] + '.' + forgedPayload + '.' + segments[2],
      );
    });

    it('refuse un jeton signé par une autre clé', async () => {
      const token = await signToken(
        { scope: 'patient' },
        { key: otherPrivateKey },
      );
      await expectRejected(token);
    });

    it('refuse un kid inconnu', async () => {
      const token = await signToken({ scope: 'patient' }, { kid: 'inconnu' });
      await expectRejected(token);
    });

    it('refuse un jeton HS256', async () => {
      const secret = new TextEncoder().encode(
        'secret-de-test-assez-long-32-octets!!',
      );
      const token = await new SignJWT({ scope: 'patient' })
        .setProtectedHeader({ alg: 'HS256', kid: KEY_ID })
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setSubject('sub-1')
        .setExpirationTime('5m')
        .sign(secret);
      await expectRejected(token);
    });

    it('refuse alg none', async () => {
      const header = encodeSegment({ alg: 'none', typ: 'JWT' });
      const payload = encodeSegment({
        iss: ISSUER,
        aud: AUDIENCE,
        sub: 'sub-1',
        scope: 'patient',
        exp: Math.floor(Date.now() / 1000) + 300,
      });
      await expectRejected(header + '.' + payload + '.');
    });

    it('refuse une chaîne vide et une chaîne aléatoire', async () => {
      await expectRejected('');
      await expectRejected('pas-un-jeton');
      await expectRejected('a.b.c');
    });
  });

  describe('scope', () => {
    const invalidScopes: unknown[] = [
      'montre patient',
      ' patient',
      'patient ',
      'PATIENT',
      'admin',
      '',
      42,
      ['patient'],
      null,
    ];
    for (const invalidScope of invalidScopes) {
      it(`refuse le scope ${JSON.stringify(invalidScope)}`, async () => {
        const token = await signToken({ scope: invalidScope }, {});
        await expectRejected(token);
      });
    }

    it('refuse un scope absent', async () => {
      const token = await signToken({}, {});
      await expectRejected(token);
    });
  });

  describe('échec fermé', () => {
    /** Vérifie qu'une panne du résolveur de clés donne un 401 générique, sans fuite d'information. */
    async function expectRejectedOnResolverFailure(
      failure: Error,
    ): Promise<void> {
      /** Simule une panne du résolveur de clés avec l'erreur fournie. */
      const failingResolver: JWTVerifyGetKey = () => {
        return Promise.reject(failure);
      };
      const failingService = new JwtVerifierService(config, failingResolver);
      const token = await signToken({ scope: 'patient' }, {});
      let thrown: unknown = null;
      try {
        await failingService.verifyToken(token);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(UnauthorizedException);
      const exception = thrown as UnauthorizedException;
      expect(exception.getStatus()).toBe(401);
      expect(exception.message).toBe(INVALID_TOKEN_MESSAGE);
      expect(JSON.stringify(exception.getResponse())).not.toContain('secret');
    }

    // Changement voulu par l'énoncé du TP8 : toute exception de vérification est traduite en 401, jamais en 503 ni 500.
    it('répond 401 quand le JWKS expire (JWKSTimeout)', async () => {
      await expectRejectedOnResolverFailure(new errors.JWKSTimeout());
    });

    it('répond 401 sur un échec réseau du JWKS', async () => {
      await expectRejectedOnResolverFailure(
        new TypeError('fetch failed https://jwks.secret.test'),
      );
    });

    it('répond 401 sur une réponse JWKS non valide', async () => {
      await expectRejectedOnResolverFailure(
        new errors.JOSEError('Expected 200 OK from the JSON Web Key Set'),
      );
      await expectRejectedOnResolverFailure(
        new errors.JWKSInvalid('JWKS invalide'),
      );
    });

    it('répond 401 sur une clé inexploitable renvoyée par le résolveur', async () => {
      const badKeyResolver = (() => {
        return Promise.resolve('pas une clé');
      }) as unknown as JWTVerifyGetKey;
      const badKeyService = new JwtVerifierService(config, badKeyResolver);
      const token = await signToken({ scope: 'patient' }, {});
      let thrown: unknown = null;
      try {
        await badKeyService.verifyToken(token);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(UnauthorizedException);
    });

    it('renvoie le même message pour tous les motifs de refus', async () => {
      const expired = await signToken(
        { scope: 'patient' },
        { expiration: '-10s' },
      );
      const badScope = await signToken({ scope: 'x' }, {});
      const messages: string[] = [];
      for (const token of [expired, badScope, 'aleatoire']) {
        try {
          await service.verifyToken(token);
        } catch (error) {
          messages.push((error as UnauthorizedException).message);
        }
      }
      expect(messages).toEqual([
        INVALID_TOKEN_MESSAGE,
        INVALID_TOKEN_MESSAGE,
        INVALID_TOKEN_MESSAGE,
      ]);
    });
  });
});
