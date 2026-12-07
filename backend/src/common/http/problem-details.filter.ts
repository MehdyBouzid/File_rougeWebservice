import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  errors?: string[];
}

interface SecurityRequest extends Request {
  requestId?: string;
  user?: {
    caregiverId?: string;
    patientId?: string;
    sub?: string;
  };
}

const PROBLEM_TYPE_BASE = 'https://veillo.local/errors';

const PROBLEM_TYPES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: `${PROBLEM_TYPE_BASE}/validation`,
  [HttpStatus.UNAUTHORIZED]: `${PROBLEM_TYPE_BASE}/unauthorized`,
  [HttpStatus.FORBIDDEN]: `${PROBLEM_TYPE_BASE}/forbidden`,
  [HttpStatus.NOT_FOUND]: `${PROBLEM_TYPE_BASE}/not-found`,
  [HttpStatus.CONFLICT]: `${PROBLEM_TYPE_BASE}/conflict`,
  [HttpStatus.TOO_MANY_REQUESTS]: `${PROBLEM_TYPE_BASE}/rate-limit`,
  [HttpStatus.INTERNAL_SERVER_ERROR]: `${PROBLEM_TYPE_BASE}/internal-error`,
};

const DEFAULT_TITLES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Données invalides',
  [HttpStatus.UNAUTHORIZED]: 'Authentification requise',
  [HttpStatus.FORBIDDEN]: 'Accès refusé',
  [HttpStatus.NOT_FOUND]: 'Ressource introuvable',
  [HttpStatus.CONFLICT]: 'Conflit métier',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Trop de requêtes',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'Erreur interne du serveur',
};

const SECURITY_LOGGED_STATUSES = new Set<number>([
  HttpStatus.UNAUTHORIZED,
  HttpStatus.FORBIDDEN,
  HttpStatus.TOO_MANY_REQUESTS,
]);

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<SecurityRequest>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let detail: string | undefined;
    let errors: string[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        detail = body;
        if (status === HttpStatus.BAD_REQUEST) {
          errors = [body];
        }
      } else if (typeof body === 'object' && body !== null) {
        const message = (body as { message?: unknown }).message;
        if (Array.isArray(message)) {
          const normalized = message.map(String);
          if (status === HttpStatus.BAD_REQUEST) {
            detail = 'La requête contient des données invalides.';
            errors = normalized;
          } else {
            detail = normalized.join('; ');
          }
        } else if (typeof message === 'string') {
          detail = message;
          if (status === HttpStatus.BAD_REQUEST) {
            errors = [message];
          }
        }
      }

      if (status === HttpStatus.TOO_MANY_REQUESTS) {
        detail = 'Trop de requêtes effectuées. Veuillez réessayer plus tard.';
        if (!response.getHeader('Retry-After')) {
          const ttlSeconds = Math.max(
            1,
            Math.ceil(Number(process.env.RATE_LIMIT_TTL_MS ?? 60_000) / 1000),
          );
          response.setHeader('Retry-After', String(ttlSeconds));
        }
      }

      if (SECURITY_LOGGED_STATUSES.has(status)) {
        const userId =
          request?.user?.caregiverId ??
          request?.user?.patientId ??
          request?.user?.sub ??
          'anonyme';
        const route = `${request?.method ?? 'UNKNOWN'} ${request?.path ?? '/'}`;
        const requestId = request?.requestId ?? 'unknown';
        this.logger.warn(
          JSON.stringify({
            event: 'security_refusal',
            status,
            user: userId,
            route,
            requestId,
          }),
        );
      }

      if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
        // Les exceptions et URL peuvent contenir des données de santé : ne pas les journaliser.
        this.logger.error(`Erreur interne du serveur (HTTP ${status}).`);
        detail = 'Une erreur interne est survenue.';
        errors = undefined;
      }
    } else {
      this.logger.error('Erreur interne du serveur (HTTP 500).');
      detail = 'Une erreur interne est survenue.';
    }

    const problem: ProblemDetails = {
      type: PROBLEM_TYPES[status] ?? `${PROBLEM_TYPE_BASE}/http-${status}`,
      title: DEFAULT_TITLES[status] ?? 'Erreur HTTP',
      status,
      ...(detail ? { detail } : {}),
      ...(errors ? { errors } : {}),
      ...(request?.originalUrl ? { instance: request.originalUrl } : {}),
    };

    response.status(status).type('application/problem+json').json(problem);
  }
}
