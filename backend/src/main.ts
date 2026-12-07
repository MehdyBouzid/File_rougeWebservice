import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { createGlobalValidationPipe } from './validation.pipe';

export interface RequestWithId extends Request {
  requestId?: string;
}

export function configureHttp(app: INestApplication): void {
  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use((req: RequestWithId, res: Response, next: NextFunction) => {
    const incomingId = req.header('x-request-id');
    const requestId =
      incomingId && /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId)
        ? incomingId
        : randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  app.use(
    helmet({
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
      },
      contentSecurityPolicy: false,
    }),
  );

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, false);
        return;
      }
      callback(null, allowedOrigins.includes(origin));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'If-Match',
      'If-None-Match',
      'X-Request-Id',
    ],
    exposedHeaders: ['Location', 'ETag', 'Retry-After', 'X-Request-Id'],
    credentials: false,
  });

  app.use(
    ...OpenApiValidator.middleware({
      apiSpec: resolve(__dirname, '../../openapi/openapi.bundle.yaml'),
      validateRequests: false,
      validateResponses: true,
      validateSecurity: false,
      fileUploader: false,
      ignoreUndocumented: true,
    }),
  );
  app.useGlobalPipes(createGlobalValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureHttp(app);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
if (require.main === module) {
  void bootstrap();
}
