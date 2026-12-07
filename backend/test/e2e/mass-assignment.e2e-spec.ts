import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ThresholdsController } from '../../src/features/thresholds/controllers/thresholds.controller';
import { ThresholdsAccessGuard } from '../../src/features/thresholds/guards/thresholds-access.guard';
import { ThresholdsService } from '../../src/features/thresholds/services/thresholds.service';
import { configureHttp } from '../../src/main';

const PATH = '/patients/22222222-2222-4222-8222-222222222222/seuils';
const ITEM = `${PATH}/33333333-3333-4333-8333-333333333333`;

class AllowSoignantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<{ user?: { caregiverId: string } }>();
    req.user = { caregiverId: 'soignant-1' };
    return true;
  }
}

describe('Protection contre le mass assignment (e2e)', () => {
  let app: INestApplication<App>;
  const service = {
    listPatientThresholds: jest.fn(),
    getPatientThreshold: jest.fn(),
    createPatientThreshold: jest.fn(),
    updatePatientThreshold: jest.fn().mockResolvedValue({
      seuilId: '33333333-3333-4333-8333-333333333333',
      patientId: '22222222-2222-4222-8222-222222222222',
      typeMesure: 'FREQUENCE_CARDIAQUE',
      valeurMin: 50,
      valeurMax: 110,
      actif: true,
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThresholdsController],
      providers: [{ provide: ThresholdsService, useValue: service }],
    })
      .overrideGuard(ThresholdsAccessGuard)
      .useClass(AllowSoignantGuard)
      .compile();

    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  it('rejette en 400 tout champ réservé ou inconnu envoyé sur PATCH /patients/:patientId/seuils/:seuilId', async () => {
    await request(app.getHttpServer())
      .patch(ITEM)
      .set('If-Match', '"v1"')
      .send({
        valeurMin: 55,
        idSeuil: '99999999-9999-4999-8999-999999999999',
        patientId: '99999999-9999-4999-8999-999999999999',
        role: 'admin',
      })
      .expect(400)
      .expect('Content-Type', /application\/problem\+json/)
      .expect(({ body }) => {
        expect(body.status).toBe(400);
        expect(body.errors).toEqual(
          expect.arrayContaining([
            'property idSeuil should not exist',
            'property patientId should not exist',
            'property role should not exist',
          ]),
        );
      });

    expect(service.updatePatientThreshold).not.toHaveBeenCalled();
  });

  it('rejette en 400 tout champ réservé ou inconnu envoyé sur POST /patients/:patientId/seuils', async () => {
    await request(app.getHttpServer())
      .post(PATH)
      .send({
        typeMesure: 'FREQUENCE_CARDIAQUE',
        valeurMin: 50,
        valeurMax: 120,
        actif: false,
        patientId: '99999999-9999-4999-8999-999999999999',
      })
      .expect(400)
      .expect('Content-Type', /application\/problem\+json/)
      .expect(({ body }) => {
        expect(body.status).toBe(400);
        expect(body.errors).toEqual(
          expect.arrayContaining([
            'property actif should not exist',
            'property patientId should not exist',
          ]),
        );
      });

    expect(service.createPatientThreshold).not.toHaveBeenCalled();
  });
});
