import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PatientsController } from '../../src/features/patients/controllers/patients.controller';
import { PatientsService } from '../../src/features/patients/services/patients.service';
import { createRefusingAuthProviders } from './auth-jwt-test-providers';
import { configureHttp } from '../../src/main';

// Vrai Controller et vrai Guard, sans remplacement de la protection.
// Pas de PostgreSQL ni de clé de signature : ces tests vérifient les refus du vrai Guard.
describe('Patients — routes protégées par le Guard JWT', () => {
  let app: INestApplication<App>;
  const service = {
    listPatients: jest.fn(),
    getPatient: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PatientsController],
      providers: createRefusingAuthProviders().concat([
        { provide: PatientsService, useValue: service },
      ]),
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => app.close());

  describe.each([
    '/patients',
    '/patients/22222222-2222-4222-8222-222222222222',
  ])('GET %s', (path) => {
    it('renvoie 401 avec challenge Bearer et erreur RFC 9457', async () => {
      await request(app.getHttpServer())
        .get(path)
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer')
        .expect('Content-Type', /application\/problem\+json/)
        .expect(({ body }) => {
          expect(body).toMatchObject({ status: 401 });
          expect(body).not.toHaveProperty('items');
          expect(body).not.toHaveProperty('patientId');
        });
      expect(service.listPatients).not.toHaveBeenCalled();
      expect(service.getPatient).not.toHaveBeenCalled();
    });

    it('refuse un Bearer et des identifiants fournis par le client', async () => {
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', 'Bearer non-verifie')
        .set('X-Caregiver-Id', '11111111-1111-4111-8111-111111111111')
        .query({ caregiverId: '11111111-1111-4111-8111-111111111111' })
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
      expect(service.listPatients).not.toHaveBeenCalled();
      expect(service.getPatient).not.toHaveBeenCalled();
    });
  });

  it('refuse l’accès avant de valider la pagination', async () => {
    await request(app.getHttpServer())
      .get('/patients?page=-1&size=0')
      .expect(401);
    expect(service.listPatients).not.toHaveBeenCalled();
  });
});
