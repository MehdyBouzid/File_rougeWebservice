import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ThresholdsController } from '../../src/features/thresholds/controllers/thresholds.controller';
import { ThresholdsAccessGuard } from '../../src/features/thresholds/guards/thresholds-access.guard';
import { ThresholdsService } from '../../src/features/thresholds/services/thresholds.service';
import { configureHttp } from '../../src/main';

const PATH = '/patients/22222222-2222-4222-8222-222222222222/seuils';
const ITEM = `${PATH}/33333333-3333-4333-8333-333333333333`;

describe('Seuils — refus HTTP par défaut avant JWT et cache', () => {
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
      providers: [
        { provide: ThresholdsService, useValue: service },
        ThresholdsAccessGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  it.each<['get' | 'post' | 'patch', string]>([
    ['get', PATH],
    ['get', ITEM],
    ['post', PATH],
    ['patch', ITEM],
  ])(
    '%s %s reste protégé, même avec un Bearer et un corps invalide',
    async (method, path) => {
      await request(app.getHttpServer())
        [method](path)
        .set('Authorization', 'Bearer non-verifie')
        .set('X-Caregiver-Id', 'identite-client')
        .send({ inconnu: true })
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer')
        .expect('Content-Type', /application\/problem\+json/)
        .expect(({ body }) => expect(body).toMatchObject({ status: 401 }));
      for (const operation of Object.values(service))
        expect(operation).not.toHaveBeenCalled();
    },
  );
});
