import { ValidationPipe } from '@nestjs/common';

/**
 * Crée le pipe de validation des DTO : refuse les propriétés inconnues, transforme en instances de
 * DTO et désactive la conversion implicite de types.
 */
export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
  });
}
