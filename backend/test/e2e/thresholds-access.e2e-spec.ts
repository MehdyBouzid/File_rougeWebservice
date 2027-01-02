import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ThresholdsController } from '../../src/features/thresholds/controllers/thresholds.controller';
import { ThresholdsService } from '../../src/features/thresholds/services/thresholds.service';
import { createRefusingAuthProviders } from './auth-jwt-test-providers';
import { configureHttp } from '../../src/main';

const PATH = '/patients/22222222-2222-4222-8222-222222222222/seuils';
const ITEM = `${PATH}/33333333-3333-4333-8333-333333333333`;

describe('Seuils — refus HTTP du Guard JWT avant le cache', () => {
  let app: INestApplication<App>;
  const service = {
    listPatientThresholds: jest.fn(),
    getPatientThreshold: jest.fn(),
    createPatientThreshold: jest.fn(),
    updatePatientThreshold: jest.fn(),
  };
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThresholdsController],
      providers: createRefusingAuthProviders().concat([
        { provide: ThresholdsService, useValue: service },
      ]),
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  describe.each<['get' | 'post' | 'patch', string]>([
    ['get', PATH],
    ['get', ITEM],
    ['post', PATH],
    ['patch', ITEM],
  ])('%s %s', (method, path) => {
    it('renvoie 401 avec un challenge Bearer nu sans jeton', async () => {
      await request(app.getHttpServer())
        [method](path)
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer')
        .expect('Content-Type', /application\/problem\+json/);
      for (const operation of Object.values(service))
        expect(operation).not.toHaveBeenCalled();
    });

    it('reste protégé, même avec un Bearer et un corps invalide', async () => {
      await request(app.getHttpServer())
        [method](path)
        .set('Authorization', 'Bearer non-verifie')
        .set('X-Caregiver-Id', 'identite-client')
        .send({ inconnu: true })
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer error="invalid_token"')
        .expect('Content-Type', /application\/problem\+json/)
        .expect(({ body }) => expect(body).toMatchObject({ status: 401 }));
      for (const operation of Object.values(service))
        expect(operation).not.toHaveBeenCalled();
    });
  });
});
