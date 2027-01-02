import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach } from '@jest/globals';
import request from 'supertest';
import { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { AUTH_JWT_KEY_RESOLVER } from '../../src/features/auth-jwt/constants/auth-jwt.tokens';
import { configureHttp } from '../../src/main';
import { assertTestDatabase, resetTestDatabase } from './test-database';
import { createTestKeyResolver } from './test-tokens';

export type IntegrationTestContext = {
  app: INestApplication<Server>;
  http: ReturnType<typeof request>;
  dataSource: DataSource;
  close: () => Promise<void>;
};

// Application réelle sur une base PostgreSQL de test ; seule la source des clés JWT est remplacée.
async function createIntegrationTestContext(): Promise<IntegrationTestContext> {
  assertTestDatabase(process.env.DB_NAME);
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(AUTH_JWT_KEY_RESOLVER)
    .useValue(await createTestKeyResolver())
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<Server>>();
  configureHttp(app);
  await app.init();
  const dataSource = app.get(DataSource);
  await resetTestDatabase(dataSource);

  return {
    app,
    http: request(app.getHttpServer()),
    dataSource,
    close: () => app.close(),
  };
}

export function setupIntegrationTestContext(): () => IntegrationTestContext {
  let context: IntegrationTestContext | undefined;

  beforeEach(async () => {
    context = await createIntegrationTestContext();
  });

  afterEach(async () => {
    if (context) {
      await context.close();
      context = undefined;
    }
  });

  return () => {
    if (!context) {
      throw new Error('Integration test context is not initialized');
    }

    return context;
  };
}
