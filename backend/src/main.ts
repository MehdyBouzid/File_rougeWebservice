import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import * as OpenApiValidator from 'express-openapi-validator';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/http/problem-details.filter';
import { createGlobalValidationPipe } from './validation.pipe';

/**
 * Configure la validation OpenAPI des réponses, la validation globale des DTO et le filtre
 * d'erreurs Problem Details. Partagée avec les tests e2e.
 */
export function configureHttp(app: INestApplication): void {
  const openApiMiddlewares = OpenApiValidator.middleware({
    apiSpec: resolve(__dirname, '../../openapi/openapi.bundle.yaml'),
    validateRequests: false,
    validateResponses: true,
    validateSecurity: false,
    fileUploader: false,
    ignoreUndocumented: true,
  });
  for (const openApiMiddleware of openApiMiddlewares) {
    app.use(openApiMiddleware);
  }
  app.useGlobalPipes(createGlobalValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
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
