import { Controller, Get, Logger, Req, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  SignJWT,
  createLocalJWKSet,
  errors,
  exportJWK,
  generateKeyPair,
} from 'jose';
import type { CryptoKey, JWK, JWTVerifyGetKey } from 'jose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ProblemDetailsFilter } from '../../../../src/common/http/problem-details.filter';
import { AuthJwtConfig } from '../../../../src/features/auth-jwt/config/auth-jwt.config';
import { AUTH_JWT_KEY_RESOLVER } from '../../../../src/features/auth-jwt/constants/auth-jwt.tokens';
import { AuthIdentityType } from '../../../../src/features/auth-jwt/enums/auth-identity-type.enum';
import { AuthIdentity } from '../../../../src/features/auth-jwt/entities/auth-identity.entity';
import type { AuthenticatedPatientRequest } from '../../../../src/features/auth-jwt/interfaces/authenticated-request.interface';
import { AuthJwtGuard } from '../../../../src/features/auth-jwt/guards/auth-jwt.guard';
import { RequiredScope } from '../../../../src/features/auth-jwt/decorators/required-scope.decorator';
import { AuthIdentitiesRepository } from '../../../../src/features/auth-jwt/repositories/auth-identities.repository';
import { AuthIdentityService } from '../../../../src/features/auth-jwt/services/auth-identity.service';
import { JwtVerifierService } from '../../../../src/features/auth-jwt/services/jwt-verifier.service';

const PATIENT_ID = '11111111-1111-1111-1111-111111111111';

@Controller('probe')
@UseGuards(AuthJwtGuard)
class ProbeController {
  /** Route réservée aux patients : renvoie l'identité posée par le Guard. */
  @Get('patient')
  @RequiredScope('patient')
  readPatient(@Req() request: AuthenticatedPatientRequest): {
    patientId: string;
  } {
    return { patientId: request.user.patientId };
  }

  /** Route réservée aux soignants. */
  @Get('soignant')
  @RequiredScope('soignant')
  readCaregiver(): { ok: boolean } {
    return { ok: true };
  }

  /** Route protégée par erreur sans @RequiredScope : erreur de configuration. */
  @Get('sans-scope')
  readWithoutScope(): { ok: boolean } {
    return { ok: true };
  }
}

// Chaîne réelle Guard + vérificateur + service d'identité, avec JWKS local et dépôt simulé.
describe('Chaîne JWT (Guard, vérificateur, identité)', () => {
  let app: INestApplication<App>;
  let privateKey: CryptoKey;
  const identities = new Map<string, AuthIdentity>();
  let localResolver: JWTVerifyGetKey;
  let resolverFailure: Error | null = null;
  let repositoryFailure: Error | null = null;

  const config = new AuthJwtConfig({
    AUTH_JWT_ISSUER: 'https://issuer.test',
    AUTH_JWT_AUDIENCE: 'api-test',
    AUTH_JWT_JWKS_URL: 'https://issuer.test/jwks.json',
  });

  /** Signe un jeton valide pour le sub et le scope donnés. */
  function signToken(subject: string, scope: string): Promise<string> {
    return new SignJWT({ scope: scope })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setSubject(subject)
      .setExpirationTime('5m')
      .sign(privateKey);
  }

  /** Enregistre une association sub vers patient. */
  function registerPatient(
    subject: string,
    type: AuthIdentityType,
    patientId?: string | null,
  ): void {
    let linkedPatientId = patientId;
    if (linkedPatientId === undefined) {
      linkedPatientId = PATIENT_ID;
    }
    const identity = new AuthIdentity();
    identity.sub = subject;
    identity.type = type;
    identity.idPatient = linkedPatientId;
    identity.idSoignant = null;
    identities.set(subject, identity);
  }

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const keyPair = await generateKeyPair('RS256');
    privateKey = keyPair.privateKey;
    const publicJwk: JWK = await exportJWK(keyPair.publicKey);
    publicJwk.kid = 'k1';
    publicJwk.alg = 'RS256';

    localResolver = createLocalJWKSet({ keys: [publicJwk] });

    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [
        AuthJwtGuard,
        JwtVerifierService,
        AuthIdentityService,
        { provide: AuthJwtConfig, useValue: config },
        {
          provide: AUTH_JWT_KEY_RESOLVER,
          useValue: ((header, token) => {
            if (resolverFailure !== null) {
              return Promise.reject(resolverFailure);
            }
            return localResolver(header, token);
          }) as JWTVerifyGetKey,
        },
        {
          provide: AuthIdentitiesRepository,
          useValue: {
            findBySub: async (
              subject: string,
            ): Promise<AuthIdentity | null> => {
              if (repositoryFailure !== null) {
                return Promise.reject(repositoryFailure);
              }
              const identity = identities.get(subject);
              if (identity === undefined) {
                return Promise.resolve(null);
              }
              return Promise.resolve(identity);
            },
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterEach(() => {
    resolverFailure = null;
    repositoryFailure = null;
    identities.clear();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  it('répond 200 et pose l’identité du patient', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await signToken('sub-patient', 'patient');
    await request(app.getHttpServer())
      .get('/probe/patient')
      .set('Authorization', 'Bearer ' + token)
      .expect(200)
      .expect({ patientId: PATIENT_ID });
  });

  it('répond 401 Bearer sans jeton, en problem+json', async () => {
    await request(app.getHttpServer())
      .get('/probe/patient')
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer')
      .expect('Content-Type', /application\/problem\+json/);
  });

  it('répond 401 invalid_token pour un jeton falsifié', async () => {
    await request(app.getHttpServer())
      .get('/probe/patient')
      .set('Authorization', 'Bearer a.b.c')
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
  });

  it('répond 401 invalid_token pour un sub sans association, même avec un scope insuffisant', async () => {
    const token = await signToken('sub-inconnu', 'patient');
    await request(app.getHttpServer())
      .get('/probe/soignant')
      .set('Authorization', 'Bearer ' + token)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
  });

  it('répond 403 insufficient_scope pour un scope insuffisant', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await signToken('sub-patient', 'patient');
    await request(app.getHttpServer())
      .get('/probe/soignant')
      .set('Authorization', 'Bearer ' + token)
      .expect(403)
      .expect('WWW-Authenticate', 'Bearer error="insufficient_scope"');
  });

  it('répond 401 pour un scope multiple, jamais tronqué', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await signToken('sub-patient', 'montre patient');
    await request(app.getHttpServer())
      .get('/probe/patient')
      .set('Authorization', 'Bearer ' + token)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
  });

  it('coupe l’accès dès que l’association est supprimée', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await signToken('sub-patient', 'patient');
    await request(app.getHttpServer())
      .get('/probe/patient')
      .set('Authorization', 'Bearer ' + token)
      .expect(200);
    identities.delete('sub-patient');
    await request(app.getHttpServer())
      .get('/probe/patient')
      .set('Authorization', 'Bearer ' + token)
      .expect(401);
  });

  it('répond 401 invalid_token pour un kid inconnu', async () => {
    const token = await new SignJWT({ scope: 'patient' })
      .setProtectedHeader({ alg: 'RS256', kid: 'inconnu' })
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setSubject('sub-patient')
      .setExpirationTime('5m')
      .sign(privateKey);
    await request(app.getHttpServer())
      .get('/probe/patient')
      .set('Authorization', 'Bearer ' + token)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
  });

  /** Vérifie une réponse d'erreur serveur : statut, pas de WWW-Authenticate et aucun détail interne dans le corps. */
  async function expectServerError(
    path: string,
    token: string,
    expectedStatus: number,
    forbiddenFragments: string[],
  ): Promise<void> {
    const response = await request(app.getHttpServer())
      .get(path)
      .set('Authorization', 'Bearer ' + token);
    expect(response.status).toBe(expectedStatus);
    expect(response.headers['www-authenticate']).toBeUndefined();
    const body = JSON.stringify(response.body);
    for (const forbiddenFragment of forbiddenFragments) {
      expect(body).not.toContain(forbiddenFragment);
    }
  }

  /** Vérifie un refus 401 invalid_token dont le corps ne contient aucun des fragments interdits. */
  async function expectBodyWithoutLeak(
    path: string,
    token: string,
    forbiddenFragments: string[],
  ): Promise<void> {
    const response = await request(app.getHttpServer())
      .get(path)
      .set('Authorization', 'Bearer ' + token);
    expect(response.status).toBe(401);
    expect(response.headers['www-authenticate']).toBe(
      'Bearer error="invalid_token"',
    );
    const body = JSON.stringify(response.body);
    for (const forbiddenFragment of forbiddenFragments) {
      expect(body).not.toContain(forbiddenFragment);
    }
  }

  // Changement voulu : une panne de dépendance n'est plus confondue avec un jeton invalide (401).
  it('répond 500 sans WWW-Authenticate ni fuite quand PostgreSQL est en panne', async () => {
    const token = await signToken('sub-patient', 'patient');
    repositoryFailure = new Error('connexion postgres secrète perdue');
    await expectServerError('/probe/patient', token, 500, [
      token,
      'sub-patient',
      'secrète',
      'postgres',
    ]);
  });

  // Changement voulu par l'énoncé du TP8 : un échec JWKS est une exception de vérification, donc 401 et jamais 500/503.
  it('répond 401 invalid_token sans fuite quand le JWKS est inatteignable (timeout)', async () => {
    const token = await signToken('sub-patient', 'patient');
    resolverFailure = new errors.JWKSTimeout();
    await expectBodyWithoutLeak('/probe/patient', token, [
      token,
      'sub-patient',
      'jwks',
    ]);
  });

  it('répond 401 invalid_token sans fuite sur un échec réseau du JWKS', async () => {
    const token = await signToken('sub-patient', 'patient');
    resolverFailure = new TypeError('fetch failed https://jwks.secret.test');
    await expectBodyWithoutLeak('/probe/patient', token, [token, 'secret']);
  });

  it('répond 401 invalid_token pour un jeton expiré', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await new SignJWT({ scope: 'patient' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setSubject('sub-patient')
      .setExpirationTime('-10s')
      .sign(privateKey);
    await expectBodyWithoutLeak('/probe/patient', token, [token]);
  });

  it('répond 401 invalid_token pour une autre audience', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await new SignJWT({ scope: 'patient' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(config.issuer)
      .setAudience('autre-api')
      .setSubject('sub-patient')
      .setExpirationTime('5m')
      .sign(privateKey);
    await expectBodyWithoutLeak('/probe/patient', token, [token]);
  });

  it('répond 401 invalid_token pour un jeton signé par une autre clé', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const otherKeyPair = await generateKeyPair('RS256');
    const token = await new SignJWT({ scope: 'patient' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setSubject('sub-patient')
      .setExpirationTime('5m')
      .sign(otherKeyPair.privateKey);
    await expectBodyWithoutLeak('/probe/patient', token, [token]);
  });

  it('répond 401 invalid_token pour alg none', async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: config.issuer,
        aud: config.audience,
        sub: 'sub-patient',
        scope: 'patient',
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    ).toString('base64url');
    await expectBodyWithoutLeak(
      '/probe/patient',
      header + '.' + payload + '.',
      [],
    );
  });

  it('répond 401 invalid_token pour le jeton abc', async () => {
    await expectBodyWithoutLeak('/probe/patient', 'abc', []);
  });

  it('répond 500 sans WWW-Authenticate pour une route sans @RequiredScope', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT);
    const token = await signToken('sub-patient', 'patient');
    await expectServerError('/probe/sans-scope', token, 500, [token]);
  });

  it('répond 500 sans WWW-Authenticate pour une identité incohérente en base', async () => {
    registerPatient('sub-patient', AuthIdentityType.PATIENT, null);
    const token = await signToken('sub-patient', 'patient');
    await expectServerError('/probe/patient', token, 500, [
      token,
      'sub-patient',
    ]);
  });
});
