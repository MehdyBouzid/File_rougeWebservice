import { Global, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { ProblemDetailsFilter } from '../../src/common/http/problem-details.filter';
import { configureV1DeprecationHeaders } from '../../src/common/http/v1-deprecation.middleware';
import { createGlobalValidationPipe } from '../../src/validation.pipe';
import { DatabaseModule } from '../../src/persistence/database.module';

// Le test HTTP du squelette reste indépendant de PostgreSQL.
const stubDataSource = {
  options: { type: 'postgres' },
  entityMetadatas: [],
  getRepository: () => ({}),
  getMongoRepository: () => ({}),
  getTreeRepository: () => ({}),
  manager: {},
  query: () => Promise.resolve([]),
  transaction: () => Promise.resolve(),
};

@Global()
@Module({
  providers: [{ provide: DataSource, useValue: stubDataSource }],
  exports: [DataSource],
})
class TestDatabaseModule {}

describe('Application (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideModule(DatabaseModule)
      .useModule(TestDatabaseModule)
      .compile();

    app = moduleRef.createNestApplication();
    configureV1DeprecationHeaders(app);
    app.useGlobalPipes(createGlobalValidationPipe());
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("répond 404 en application/problem+json sur une route qui n'existe pas encore", () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(404)
      .expect('Content-Type', /application\/problem\+json/)
      .expect((res) => {
        expect(res.body).toMatchObject({
          type: 'https://veillo.local/errors/not-found',
          status: 404,
        });
      });

    it('annonce la dépréciation et la route successeur pour une réponse V1', async () => {
      const response = await request(app.getHttpServer())
        .get('/alerts?status=ACTIVE')
        .expect(401);

      expect(response.headers.deprecation).toBe('@1796256000');
      expect(response.headers.sunset).toBe('Thu, 03 Jun 2027 00:00:00 GMT');
      expect(response.headers.link).toBe(
        '</v2/alerts?status=ACTIVE>; rel="successor-version"',
      );
    });

    it('ne marque pas les chemins V2 comme dépréciés', async () => {
      const response = await request(app.getHttpServer())
        .get('/v2/alerts')
        .expect(404);

      expect(response.headers.deprecation).toBeUndefined();
      expect(response.headers.sunset).toBeUndefined();
      expect(response.headers.link).toBeUndefined();
    });
  });
});
