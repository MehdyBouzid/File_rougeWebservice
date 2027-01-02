import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createEtag } from '../../src/common/cache/etag.util';
import { MeasurementType } from '../../src/common/types/measurement-type.enum';
import { ThresholdsController } from '../../src/features/thresholds/controllers/thresholds.controller';
import type { AuthenticatedCaregiverRequest } from '../../src/features/auth-jwt/interfaces/authenticated-request.interface';
import { ThresholdsService } from '../../src/features/thresholds/services/thresholds.service';
import { AuthJwtGuard } from '../../src/features/auth-jwt/guards/auth-jwt.guard';
import { configureHttp } from '../../src/main';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const SEUIL_ID = '33333333-3333-4333-8333-333333333333';
const ITEM_PATH = `/patients/${PATIENT_ID}/seuils/${SEUIL_ID}`;
const threshold = {
  seuilId: SEUIL_ID,
  patientId: PATIENT_ID,
  typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
  valeurMin: 60,
  valeurMax: 100,
  actif: true,
};

class AuthorizedThresholdsGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedCaregiverRequest>();
    request.user = { caregiverId: '11111111-1111-4111-8111-111111111111' };
    return true;
  }
}

describe('Cache HTTP des seuils', () => {
  let app: INestApplication<App>;
  const service = {
    listPatientThresholds: jest.fn(),
    getPatientThreshold: jest.fn(),
    updatePatientThreshold: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThresholdsController],
      providers: [{ provide: ThresholdsService, useValue: service }],
    })
      .overrideGuard(AuthJwtGuard)
      .useClass(AuthorizedThresholdsGuard)
      .compile();

    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service.listPatientThresholds.mockResolvedValue({ items: [threshold] });
    service.getPatientThreshold.mockResolvedValue(threshold);
    service.updatePatientThreshold.mockResolvedValue(threshold);
  });

  afterAll(async () => {
    await app.close();
  });

  it('renvoie le seuil avec un ETag fort', async () => {
    const response = await request(app.getHttpServer())
      .get(ITEM_PATH)
      .expect(200);

    expect(response.headers.etag).toMatch(/^"[0-9a-f]{64}"$/);
    expect(response.body).toEqual(threshold);
  });

  it('renvoie un nouvel ETag après PATCH', async () => {
    const updatedThreshold = Object.assign({}, threshold, { valeurMax: 101 });
    service.updatePatientThreshold.mockResolvedValue(updatedThreshold);
    const updateResponse = await request(app.getHttpServer())
      .patch(ITEM_PATH)
      .set('If-Match', createEtag(threshold))
      .send({ valeurMax: 101 })
      .expect(200);

    expect(updateResponse.headers.etag).toBe(createEtag(updatedThreshold));
  });

  it('n’ajoute pas d’ETag automatique à la collection', async () => {
    const collectionResponse = await request(app.getHttpServer())
      .get(`/patients/${PATIENT_ID}/seuils`)
      .expect(200);
    expect(collectionResponse.headers.etag).toBeUndefined();
  });

  it('renvoie 304 sans corps lorsque If-None-Match correspond', async () => {
    const firstResponse = await request(app.getHttpServer())
      .get(ITEM_PATH)
      .expect(200);
    const etag = firstResponse.headers.etag;

    const notModifiedResponse = await request(app.getHttpServer())
      .get(ITEM_PATH)
      .set('If-None-Match', etag)
      .expect(304)
      .expect('ETag', etag);

    expect(notModifiedResponse.text).toBe('');
  });
});
