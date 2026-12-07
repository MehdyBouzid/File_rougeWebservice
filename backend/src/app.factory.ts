import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Server } from 'node:http';
import type { Express } from 'express';
import { AppModule } from './app.module';
import { configureV1DeprecationHeaders } from './common/http/v1-deprecation.middleware';
import { createGlobalValidationPipe } from './validation.pipe';

export type AppCreator = () => Promise<INestApplication<Server>>;

export async function buildApp(
  createApp: AppCreator = () =>
    NestFactory.create<INestApplication<Server>>(AppModule),
): Promise<INestApplication<Server>> {
  const app = await createApp();
  configureV1DeprecationHeaders(app);
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.disable('etag');
  app.useGlobalPipes(createGlobalValidationPipe());
  return app;
}
