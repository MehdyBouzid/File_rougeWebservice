import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ConsentsController } from '../../src/features/consents/controllers/consents.controller';
import { ConsentsService } from '../../src/features/consents/services/consents.service';
import { createRefusingAuthProviders } from './auth-jwt-test-providers';
import { configureHttp } from '../../src/main';

// Vrai Controller et vrai Guard JWT, sans clé de signature : tout appel doit être refusé.
describe('Consentements — routes protégées par le Guard JWT', () => {
  let app: INestApplication<App>;
  const service = { listMyConsents: jest.fn(), withdrawConsent: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ConsentsController],
      providers: createRefusingAuthProviders().concat([
        { provide: ConsentsService, useValue: service },
      ]),
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  describe.each([
    ['get', '/patients/me/consents'],
    ['delete', '/patients/me/consents/33333333-3333-4333-8333-333333333333'],
  ] as const)('%s %s', (method, path) => {
    it('renvoie 401 avec challenge Bearer et erreur RFC 9457', async () => {
      await request(app.getHttpServer())
        [method](path)
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer')
        .expect('Content-Type', /application\/problem\+json/)
        .expect(({ body }) => expect(body).toMatchObject({ status: 401 }));
      expect(service.listMyConsents).not.toHaveBeenCalled();
      expect(service.withdrawConsent).not.toHaveBeenCalled();
    });

    it('ignore les tentatives d’identité client et un jeton non vérifié', async () => {
      await request(app.getHttpServer())
        [method](path)
        .set('Authorization', 'Bearer non-verifie')
        .set('X-Patient-Id', '22222222-2222-4222-8222-222222222222')
        .query({ patientId: '22222222-2222-4222-8222-222222222222' })
        .expect(401);
      expect(service.listMyConsents).not.toHaveBeenCalled();
      expect(service.withdrawConsent).not.toHaveBeenCalled();
    });
  });
});
