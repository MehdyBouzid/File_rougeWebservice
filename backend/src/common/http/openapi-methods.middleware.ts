import { MethodNotAllowedException } from '@nestjs/common';
import type { RequestHandler } from 'express';
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';

const HTTP_METHODS = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
  'connect',
]);

type OpenApiRoute = {
  path: RegExp;
  methods: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPathPattern(path: string): RegExp {
  const expression = path
    .split(/(\{[^{}]+\})/g)
    .map((part) =>
      part.startsWith('{') && part.endsWith('}')
        ? '[^/]+'
        : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  return new RegExp(`^${expression}/?$`, 'i');
}

function loadOpenApiRoutes(apiSpecPath: string): OpenApiRoute[] {
  const document: unknown = load(readFileSync(apiSpecPath, 'utf8'));
  if (!isRecord(document) || !isRecord(document.paths)) {
    throw new Error('Le bundle OpenAPI doit définir un objet paths.');
  }

  const routes = Object.entries(document.paths).flatMap(([path, pathItem]) => {
    if (!isRecord(pathItem)) {
      throw new Error(`Le chemin OpenAPI ${path} doit être un objet.`);
    }

    const methods = Object.keys(pathItem).filter((method) =>
      HTTP_METHODS.has(method.toLowerCase()),
    );
    return methods.length > 0 ? [{ path: toPathPattern(path), methods }] : [];
  });

  if (routes.length === 0) {
    throw new Error('Le bundle OpenAPI ne contient aucune opération HTTP.');
  }

  return routes;
}

export function createOpenApiMethodsMiddleware(
  apiSpecPath: string,
): RequestHandler {
  const routes = loadOpenApiRoutes(apiSpecPath);

  return (request, response, next) => {
    if (request.method === 'OPTIONS') {
      next();
      return;
    }

    const route = routes.find(({ path }) => path.test(request.path));
    if (!route || route.methods.includes(request.method.toLowerCase())) {
      next();
      return;
    }

    const allowedMethods = [...route.methods];
    if (route.methods.includes('get') && !route.methods.includes('head')) {
      allowedMethods.splice(route.methods.indexOf('get') + 1, 0, 'head');
    }
    response.setHeader(
      'Allow',
      allowedMethods.map((method) => method.toUpperCase()).join(', '),
    );
    next(
      new MethodNotAllowedException(
        'La méthode HTTP n’est pas autorisée pour cette ressource.',
      ),
    );
  };
}
