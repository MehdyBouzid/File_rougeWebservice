import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HealthController } from '../../src/common/health/health.controller';
import { configureHttp } from '../../src/main';

describe('OpenAPI method handling (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  afterAll(async () => app.close());

  it('exposes the liveness probe used by CI', async () => {
    await request(app.getHttpServer())
      .get('/health/live')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('returns 405 and Allow for an unsupported method on a documented path', async () => {
    await new request.Test(app.getHttpServer(), 'TRACE', '/alerts')
      .expect(405)
      .expect('Allow', /GET/i)
      .expect('Content-Type', /application\/problem\+json/)
      .expect(({ body }) => expect(body).toMatchObject({ status: 405 }));
  });

  it('keeps an unknown path as a 404', async () => {
    await request(app.getHttpServer())
      .get('/not-in-openapi')
      .expect(404)
      .expect('Content-Type', /application\/problem\+json/);
  });
});
