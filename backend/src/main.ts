import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import * as OpenApiValidator from 'express-openapi-validator';
import { resolve } from 'node:path';
import type { Express } from 'express';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { createOpenApiMethodsMiddleware } from './common/http/openapi-methods.middleware';
import { configureV1DeprecationHeaders } from './common/http/v1-deprecation.middleware';
import { createGlobalValidationPipe } from './validation.pipe';

export function configureHttp(app: INestApplication): void {
  configureV1DeprecationHeaders(app);
  const apiSpec = resolve(__dirname, '../../openapi/openapi.bundle.yaml');
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.disable('etag');
  app.use(createOpenApiMethodsMiddleware(apiSpec));
  app.use(
    ...OpenApiValidator.middleware({
      apiSpec,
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
