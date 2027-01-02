import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { MeasurementsController } from '../../src/features/measurements/controllers/measurements.controller';
import { MeasurementsService } from '../../src/features/measurements/services/measurements.service';
import { createRefusingAuthProviders } from './auth-jwt-test-providers';
import { configureHttp } from '../../src/main';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const batch = {
  patientId: PATIENT_ID,
  batchId: 'lot-test',
  measurements: [
    {
      horodatage: '2026-11-19T10:00:00Z',
      frequenceCardiaque: 75,
      spo2: 98,
      pas: 120,
    },
  ],
};

// Vrai Controller et vrai Guard, sans remplacement de la protection.
// Pas de PostgreSQL ni de clé de signature : ces tests vérifient les refus du vrai Guard.
describe('Mesures — routes protégées par le Guard JWT', () => {
  let app: INestApplication<App>;
  const service = {
    ingestBatch: jest.fn(),
    listPatientMeasurements: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MeasurementsController],
      providers: createRefusingAuthProviders().concat([
        { provide: MeasurementsService, useValue: service },
      ]),
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => app.close());

  const routes = [
    [
      'POST /measurements',
      () => request(app.getHttpServer()).post('/measurements').send(batch),
    ],
    [
      'GET /patients/{patientId}/measurements',
      () =>
        request(app.getHttpServer()).get(
          `/patients/${PATIENT_ID}/measurements`,
        ),
    ],
  ] as const;

  describe.each(routes)('%s', (_label, send) => {
    it('renvoie 401 avec challenge Bearer et erreur RFC 9457', async () => {
      await send()
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer')
        .expect('Content-Type', /application\/problem\+json/)
        .expect(({ body }) => {
          expect(body).toMatchObject({ status: 401 });
          expect(body).not.toHaveProperty('items');
          expect(body).not.toHaveProperty('batchId');
        });
      expect(service.ingestBatch).not.toHaveBeenCalled();
      expect(service.listPatientMeasurements).not.toHaveBeenCalled();
    });

    it('refuse un Bearer et une identité fournie par le client', async () => {
      await send()
        .set('Authorization', 'Bearer non-verifie')
        .set('X-Caregiver-Id', '11111111-1111-4111-8111-111111111111')
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
      expect(service.ingestBatch).not.toHaveBeenCalled();
      expect(service.listPatientMeasurements).not.toHaveBeenCalled();
    });
  });

  it('refuse l’accès avant de valider un lot invalide ou une pagination invalide', async () => {
    await request(app.getHttpServer())
      .post('/measurements')
      .send(Object.assign({}, batch, { measurements: [] }))
      .expect(401);
    await request(app.getHttpServer())
      .get(`/patients/${PATIENT_ID}/measurements?page=-1&size=0`)
      .expect(401);
    expect(service.ingestBatch).not.toHaveBeenCalled();
    expect(service.listPatientMeasurements).not.toHaveBeenCalled();
  });
});
