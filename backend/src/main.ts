import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import * as OpenApiValidator from 'express-openapi-validator';
import { resolve } from 'node:path';
import type { Express } from 'express';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { createOpenApiMethodsMiddleware } from './common/http/openapi-methods.middleware';
import { SwaggerUiDocumentation } from './common/http/swagger-ui-documentation';
import { configureV1DeprecationHeaders } from './common/http/v1-deprecation.middleware';
import { createGlobalValidationPipe } from './validation.pipe';

/**
 * Configure la validation OpenAPI des réponses, la validation globale des DTO, le filtre
 * d'erreurs Problem Details et Swagger UI en développement. Partagée avec les tests e2e.
 */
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
  const documentation = new SwaggerUiDocumentation(
    apiSpec,
    process.env.NODE_ENV,
  );
  documentation.register(app);
}

/** Démarre l'application HTTP sur `PORT` (3000 par défaut). */
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureHttp(app);
  app.enableShutdownHooks();
  let port: string | number = 3000;
  if (process.env.PORT !== undefined) {
    port = process.env.PORT;
  }
  await app.listen(port, '0.0.0.0');
}
if (require.main === module) {
  void bootstrap();
}
