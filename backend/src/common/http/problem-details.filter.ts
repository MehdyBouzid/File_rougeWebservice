import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  errors?: string[];
}

const PROBLEM_TYPE_BASE = 'https://veillo.local/errors';

const PROBLEM_TYPES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: `${PROBLEM_TYPE_BASE}/validation`,
  [HttpStatus.NOT_FOUND]: `${PROBLEM_TYPE_BASE}/not-found`,
  [HttpStatus.CONFLICT]: `${PROBLEM_TYPE_BASE}/conflict`,
  [HttpStatus.INTERNAL_SERVER_ERROR]: `${PROBLEM_TYPE_BASE}/internal-error`,
};

const DEFAULT_TITLES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Données invalides',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'Méthode non autorisée',
  [HttpStatus.NOT_FOUND]: 'Ressource introuvable',
  [HttpStatus.CONFLICT]: 'Conflit métier',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'Erreur interne du serveur',
};

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  /**
   * Convertit toute exception en réponse Problem Details (`application/problem+json`). Les erreurs
   * 5xx sont journalisées sans donnée sensible et exposent un message générique.
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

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
          const normalized: string[] = [];
          for (const messageItem of message) {
            normalized.push(String(messageItem));
          }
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

      if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
        // Les exceptions et URL peuvent contenir des données de santé : ne journaliser que le type
        // de l'exception et, pour la base, le code PostgreSQL (jamais le message ni la stack).
        this.logger.error(
          `Erreur interne du serveur (HTTP ${status}${this.describeExceptionForLog(exception)}).`,
        );
        detail = 'Une erreur interne est survenue.';
        errors = undefined;
      }
    } else {
      this.logger.error(
        `Erreur interne du serveur (HTTP 500${this.describeExceptionForLog(exception)}).`,
      );
      detail = 'Une erreur interne est survenue.';
    }

    let type = `${PROBLEM_TYPE_BASE}/http-${status}`;
    if (status in PROBLEM_TYPES) {
      type = PROBLEM_TYPES[status];
    }
    let title = 'Erreur HTTP';
    if (status in DEFAULT_TITLES) {
      title = DEFAULT_TITLES[status];
    }

    const problem: ProblemDetails = {
      type: type,
      title: title,
      status: status,
    };
    if (detail) {
      problem.detail = detail;
    }
    if (errors) {
      problem.errors = errors;
    }
    if (request && request.originalUrl) {
      problem.instance = request.originalUrl;
    }

    response.status(status).type('application/problem+json').json(problem);
  }

  /**
   * Construit le suffixe de log sans donnée sensible : type de l'exception et, pour une erreur de
   * requête TypeORM, code PostgreSQL à 5 caractères. Une valeur qui n'est pas une `Error` n'est jamais inspectée.
   */
  private describeExceptionForLog(exception: unknown): string {
    if (!(exception instanceof Error)) {
      return ', type : valeur non Error';
    }

    let description = `, type : ${exception.constructor.name}`;
    if (exception instanceof QueryFailedError) {
      const driverError = exception.driverError as { code?: unknown };
      const isPostgresCode =
        typeof driverError.code === 'string' &&
        /^[0-9A-Z]{5}$/.test(driverError.code);
      if (isPostgresCode) {
        description = `${description}, code PostgreSQL : ${String(driverError.code)}`;
      }
    }
    return description;
  }
}
