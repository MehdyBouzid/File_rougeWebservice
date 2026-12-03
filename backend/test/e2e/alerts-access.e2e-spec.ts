import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AlertsController } from '../../src/features/alerts/controllers/alerts.controller';
import { AlertsAccessGuard } from '../../src/features/alerts/guards/alerts-access.guard';
import { AlertsService } from '../../src/features/alerts/services/alerts.service';
import { configureHttp } from '../../src/main';

const ALERT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

// Vrai Controller et vrai Guard, sans remplacement de la protection.
// Pas de PostgreSQL ni de JWT : ces tests vérifient uniquement le refus par défaut.
describe('Alertes — routes protégées avant le raccordement JWT', () => {
  let app: INestApplication<App>;
  const service = {
    listAlerts: jest.fn(),
    getAlertDetail: jest.fn(),
    acknowledgeAlert: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AlertsController],
      providers: [
        { provide: AlertsService, useValue: service },
        AlertsAccessGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => app.close());

  const expectNoServiceCall = () => {
    expect(service.listAlerts).not.toHaveBeenCalled();
    expect(service.getAlertDetail).not.toHaveBeenCalled();
    expect(service.acknowledgeAlert).not.toHaveBeenCalled();
  };

  const routes = [
    ['GET /alerts', () => request(app.getHttpServer()).get('/alerts')],
    [
      'GET /alerts/{alertId}',
      () => request(app.getHttpServer()).get(`/alerts/${ALERT_ID}`),
    ],
    [
      'PATCH /alerts/{alertId}',
      () =>
        request(app.getHttpServer())
          .patch(`/alerts/${ALERT_ID}`)
          .send({ statut: 'TRAITEE' }),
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
          expect(body).not.toHaveProperty('alertId');
        });
      expectNoServiceCall();
    });

    it('refuse un Bearer et une identité fournie par le client', async () => {
      await send()
        .set('Authorization', 'Bearer non-verifie')
        .set('X-Caregiver-Id', '11111111-1111-4111-8111-111111111111')
        .query({ caregiverId: '11111111-1111-4111-8111-111111111111' })
        .expect(401);
      expectNoServiceCall();
    });
  });

  it('refuse l’accès avant de valider une pagination ou un statut invalides', async () => {
    await request(app.getHttpServer())
      .get('/alerts?page=-1&size=0')
      .expect(401);
    await request(app.getHttpServer())
      .patch(`/alerts/${ALERT_ID}`)
      .send({ statut: 'ACTIVE' })
      .expect(401);
    expectNoServiceCall();
  });
});
