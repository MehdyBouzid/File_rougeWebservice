import {
    Controller,
    Get,
    type INestApplication,
    Req,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureHttp } from '../../src/main';

interface ProbeRequest extends Request {
    user?: { caregiverId?: string; patientId?: string };
}

@Controller('rate-limit-probe')
class RateLimitProbeController {
    @Get('public')
    publicRoute() {
        return { ok: true };
    }

    @Get('authenticated')
    authenticatedRoute(@Req() req: ProbeRequest) {
        return { ok: true, user: req.user };
    }
}

describe('Rate limiting global (e2e)', () => {
    let app: INestApplication<App>;
    const limit = 3;

    beforeAll(async () => {
        process.env.RATE_LIMIT_TTL_MS = '60000';
        process.env.RATE_LIMIT_MAX = String(limit);

        const moduleRef = await Test.createTestingModule({
            imports: [AppModule],
            controllers: [RateLimitProbeController],
        }).compile();

        app = moduleRef.createNestApplication();
        app.use((req: ProbeRequest, _res: unknown, next: () => void) => {
            const userId = req.header('x-test-user-id');
            if (userId) {
                req.user = { caregiverId: userId };
            }
            next();
        });
        configureHttp(app);
        await app.init();
    });

    afterAll(async () => {
        delete process.env.RATE_LIMIT_TTL_MS;
        delete process.env.RATE_LIMIT_MAX;
        await app.close();
    });

    it('renvoie 429 avec Retry-After à la N+1ème requête sur une route publique (par IP)', async () => {
        for (let i = 0; i < limit; i++) {
            await request(app.getHttpServer())
                .get('/rate-limit-probe/public')
                .expect(200);
        }

        await request(app.getHttpServer())
            .get('/rate-limit-probe/public')
            .expect(429)
            .expect('Content-Type', /application\/problem\+json/)
            .expect((res) => {
                const retryAfter = Number(res.headers['retry-after']);
                expect(Number.isFinite(retryAfter)).toBe(true);
                expect(retryAfter).toBeGreaterThan(0);
                expect(res.body).toMatchObject({
                    status: 429,
                    type: 'https://veillo.local/errors/rate-limit',
                });
            });
    });

    it('isole le quota par utilisateur authentifié indépendamment de l IP', async () => {
        for (let i = 0; i < limit; i++) {
            await request(app.getHttpServer())
                .get('/rate-limit-probe/authenticated')
                .set('x-test-user-id', 'soignant-alpha')
                .expect(200);
        }

        await request(app.getHttpServer())
            .get('/rate-limit-probe/authenticated')
            .set('x-test-user-id', 'soignant-alpha')
            .expect(429)
            .expect((res) => {
                expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
            });

        await request(app.getHttpServer())
            .get('/rate-limit-probe/authenticated')
            .set('x-test-user-id', 'soignant-beta')
            .expect(200);
    });
});