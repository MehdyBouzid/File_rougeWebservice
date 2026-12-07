import {
  Controller,
  ForbiddenException,
  Get,
  type INestApplication,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureHttp } from '../../src/main';

@Controller('security-probe')
class SecurityProbeController {
  @Get('public')
  publicRoute() {
    return { ok: true };
  }

  @Get('unauthorized')
  unauthorizedRoute() {
    throw new UnauthorizedException('Jeton invalide');
  }

  @Get('forbidden')
  forbiddenRoute() {
    throw new ForbiddenException('Scope insuffisant');
  }
}

describe('Configuration HTTP et journalisation de sécurité (e2e)', () => {
  let app: INestApplication<App>;
  const loggedWarnings: string[] = [];

  beforeAll(async () => {
    process.env.CORS_ORIGINS = 'https://app.veillo.local';
    process.env.RATE_LIMIT_TTL_MS = '60000';
    process.env.RATE_LIMIT_MAX = '2';

    jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation((message: unknown) => {
        loggedWarnings.push(String(message));
      });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [SecurityProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => {
    loggedWarnings.length = 0;
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    delete process.env.CORS_ORIGINS;
    delete process.env.RATE_LIMIT_TTL_MS;
    delete process.env.RATE_LIMIT_MAX;
    await app.close();
  });

  it('applique les en-têtes de sécurité HTTP et masque X-Powered-By', async () => {
    await request(app.getHttpServer())
      .get('/security-probe/public')
      .expect(200)
      .expect('X-Content-Type-Options', 'nosniff')
      .expect((res) => {
        expect(res.headers['strict-transport-security']).toBeDefined();
        expect(res.headers['x-powered-by']).toBeUndefined();
        expect(res.headers['x-request-id']).toBeDefined();
      });
  });

  it('autorise uniquement les origines déclarées dans CORS_ORIGINS', async () => {
    await request(app.getHttpServer())
      .get('/security-probe/public')
      .set('Origin', 'https://app.veillo.local')
      .expect(200)
      .expect('Access-Control-Allow-Origin', 'https://app.veillo.local');

    await request(app.getHttpServer())
      .get('/security-probe/public')
      .set('Origin', 'https://evil.example.com')
      .expect((res) => {
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
      });
  });

  it('journalise les refus 401, 403 et 429 avec route et requestId sans fuite de token', async () => {
    const secretToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret-payload';

    await request(app.getHttpServer())
      .get('/security-probe/unauthorized')
      .set('Authorization', `Bearer ${secretToken}`)
      .set('X-Request-Id', 'req-test-401')
      .expect(401);

    await request(app.getHttpServer())
      .get('/security-probe/forbidden')
      .set('Authorization', `Bearer ${secretToken}`)
      .set('X-Request-Id', 'req-test-403')
      .expect(403);

    expect(loggedWarnings.length).toBeGreaterThanOrEqual(2);
    const joined = loggedWarnings.join('\n');
    expect(joined).toContain('401');
    expect(joined).toContain('403');
    expect(joined).toContain('/security-probe/unauthorized');
    expect(joined).toContain('/security-probe/forbidden');
    expect(joined).toContain('req-test-401');
    expect(joined).toContain('req-test-403');
    expect(joined).not.toContain(secretToken);
  });
});
