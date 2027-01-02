import { Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { exportJWK, generateKeyPair } from 'jose';
import type { CryptoKey, JWK } from 'jose';
import { createServer } from 'node:http';
import type { Server, ServerResponse } from 'node:http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureHttp } from '../../src/main';
import {
  WORLD_A,
  assertTestDatabase,
  resetTestDatabase,
} from './test-database';
import { signTestToken } from './test-tokens';

// Complète security.int-spec.ts, qui remplace la source des clés : ici l'application garde la sienne et
// lit par HTTP le JWKS d'un émetteur externe. Références : docs/design.md, section 7.

// Identifiant de clé que signTestToken inscrit dans l'en-tête de chaque jeton.
const TOKEN_KEY_ID = 'integration-test-key';

/** Émetteur externe de test : il détient sa propre paire RS256 et publie la clé publique en HTTP. */
class TestJwksIssuer {
  isAvailable = true;
  requestCount = 0;
  private readonly server: Server;

  /** Prépare le serveur local avec la paire de clés de cet émetteur. */
  constructor(
    private readonly privateKey: CryptoKey,
    private readonly publicJwk: JWK,
  ) {
    this.server = createServer((_incomingRequest, response) => {
      this.serveKeys(response);
    });
  }

  /** Démarre l'émetteur sur un port libre et retourne l'adresse de son JWKS. */
  async start(): Promise<string> {
    await new Promise<void>((resolve) => {
      this.server.listen(0, '127.0.0.1', resolve);
    });
    const address = this.server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Serveur JWKS de test sans port TCP.');
    }
    return `http://127.0.0.1:${address.port}/jwks.json`;
  }

  /** Signe un jeton que seule la clé publiée par cet émetteur permet de vérifier. */
  async createAuthorizationHeader(
    subject: string,
    scope: string,
  ): Promise<string> {
    const token = await signTestToken(
      { sub: subject, scopes: scope },
      this.privateKey,
    );
    return `Bearer ${token}`;
  }

  /** Ferme les connexions et libère le port. */
  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => {
      this.server.close(() => {
        resolve();
      });
    });
  }

  /** Compte chaque lecture du JWKS et répond par les clés, ou par une indisponibilité. */
  private serveKeys(response: ServerResponse): void {
    this.requestCount += 1;
    if (!this.isAvailable) {
      response.statusCode = 503;
      response.end();
      return;
    }
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ keys: [this.publicJwk] }));
  }
}

describe('Chaîne JWT avec émetteur JWKS externe (PostgreSQL réel)', () => {
  let issuer: TestJwksIssuer;
  let app: INestApplication<Server>;
  let dataSource: DataSource;

  // Démarre l'émetteur puis l'application, qui lit l'adresse du JWKS à sa construction.
  beforeEach(async () => {
    assertTestDatabase(process.env.DB_NAME);
    const keyPair = await generateKeyPair('RS256');
    const publicJwk = await exportJWK(keyPair.publicKey);
    publicJwk.kid = TOKEN_KEY_ID;
    issuer = new TestJwksIssuer(keyPair.privateKey, publicJwk);
    process.env.AUTH_JWT_JWKS_URL = await issuer.start();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<Server>>();
    configureHttp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await resetTestDatabase(dataSource);
  });

  // Arrête l'application et l'émetteur pour que chaque cas reparte d'un cache de clés vide.
  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
    await issuer.stop();
  });

  it('vérifie les jetons avec le JWKS de l’émetteur, résout chaque identité en base et réutilise les clés', async () => {
    const caregiverAuthorization = await issuer.createAuthorizationHeader(
      WORLD_A.caregiverSub,
      'soignant',
    );
    const patientAuthorization = await issuer.createAuthorizationHeader(
      WORLD_A.patientSub,
      'patient',
    );
    expect(issuer.requestCount).toBe(0);

    const patientsResponse = await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', caregiverAuthorization);
    const consentsResponse = await request(app.getHttpServer())
      .get('/patients/me/consents')
      .set('Authorization', patientAuthorization);

    expect(patientsResponse.status).toBe(200);
    expect(patientsResponse.body).toMatchObject({
      items: [{ patientId: WORLD_A.patientId }],
      totalItems: 1,
    });
    expect(consentsResponse.status).toBe(200);
    expect(consentsResponse.body).toMatchObject({
      items: [{ consentId: WORLD_A.consentId }],
    });
    expect(issuer.requestCount).toBe(1);
  });

  it('répond 401 invalid_token quand l’émetteur ne publie pas ses clés', async () => {
    issuer.isAvailable = false;
    const caregiverAuthorization = await issuer.createAuthorizationHeader(
      WORLD_A.caregiverSub,
      'soignant',
    );

    const response = await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', caregiverAuthorization);

    expect(issuer.requestCount).toBe(1);
    expect(response.status).toBe(401);
    expect(response.headers['www-authenticate']).toBe(
      'Bearer error="invalid_token"',
    );
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.text).not.toContain(WORLD_A.caregiverSub);
    expect(response.text).not.toContain('jwks');
  });

  it('répond 500 sans WWW-Authenticate ni fuite quand la base est coupée pendant la résolution d’identité', async () => {
    const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const caregiverAuthorization = await issuer.createAuthorizationHeader(
      WORLD_A.caregiverSub,
      'soignant',
    );
    await dataSource.destroy();

    const response = await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', caregiverAuthorization);

    // Le JWKS a été lu : le jeton est passé, la panne vient bien de la lecture de l'identité.
    expect(issuer.requestCount).toBe(1);
    expect(response.status).toBe(500);
    expect(response.headers['www-authenticate']).toBeUndefined();
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.text).not.toContain(WORLD_A.caregiverSub);
    expect(response.text).not.toContain('identite_authentification');
    const loggedMessages = JSON.stringify(errorLog.mock.calls);
    expect(loggedMessages).toContain(
      'Erreur inattendue pendant l’authentification',
    );
    expect(loggedMessages).not.toContain(WORLD_A.caregiverSub);
    expect(loggedMessages).not.toContain('identite_authentification');
  });
});
