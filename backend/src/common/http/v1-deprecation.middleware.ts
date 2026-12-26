import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const V1_PATHS = [
  /^\/measurements$/,
  /^\/patients\/[^/]+\/measurements$/,
  /^\/patients$/,
  /^\/patients\/[^/]+$/,
  /^\/alerts$/,
  /^\/alerts\/[^/]+$/,
  /^\/patients\/me\/consents$/,
  /^\/patients\/me\/consents\/[^/]+$/,
  /^\/patients\/[^/]+\/seuils$/,
  /^\/patients\/[^/]+\/seuils\/[^/]+$/,
];

export function configureV1DeprecationHeaders(app: INestApplication): void {
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestPath = request.path.toLowerCase().replace(/\/+$/, '');
    if (V1_PATHS.some((path) => path.test(requestPath))) {
      response.setHeader('Deprecation', '@1796256000');
      response.setHeader('Sunset', 'Thu, 03 Jun 2027 00:00:00 GMT');
      response.setHeader(
        'Link',
        `</v2${request.originalUrl}>; rel="successor-version"`,
      );
    }

    next();
  });
}
