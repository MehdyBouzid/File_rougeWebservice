import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { INVALID_TOKEN_MESSAGE } from '../constants/auth-jwt.errors';
import type { AuthScope } from '../constants/auth-scope';
import { RequiredScope } from '../decorators/required-scope.decorator';
import type { AuthenticatedUser } from '../interfaces/authenticated-request.interface';
import { AuthIdentityService } from '../services/auth-identity.service';
import { JwtVerifierService } from '../services/jwt-verifier.service';
import { describeErrorForLog } from '../utils/describe-error-for-log';

// Protège une route : enchaîne la lecture de l'en-tête, la vérification du jeton et la résolution de
// l'identité, pose `request.user` et annonce la nature d'un refus dans WWW-Authenticate (RFC 6750).
@Injectable()
export class AuthJwtGuard implements CanActivate {
  private readonly logger = new Logger(AuthJwtGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly jwtVerifierService: JwtVerifierService,
    private readonly authIdentityService: AuthIdentityService,
  ) {}

  /** Laisse passer la requête si le jeton, l'identité et le scope conviennent ; sinon lève 401, 403 ou 500. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Le scope exigé est lu en premier : une route mal déclarée échoue quel que soit l'appelant.
    const requiredScope = this.readRequiredScope(context);
    const httpContext = context.switchToHttp();
    const request = httpContext.getRequest<
      Request & { user?: AuthenticatedUser }
    >();
    const response = httpContext.getResponse<Response>();
    const token = this.readBearerToken(request, response);

    try {
      const verifiedToken = await this.jwtVerifierService.verifyToken(token);
      request.user = await this.authIdentityService.resolveAuthorizedUser(
        verifiedToken.subject,
        verifiedToken.scope,
        requiredScope,
      );
    } catch (error) {
      throw this.buildRefusal(error, response);
    }
    return true;
  }

  /** Lit le scope de la route, sinon de son Controller ; son absence est un oubli de configuration (500). */
  private readRequiredScope(context: ExecutionContext): AuthScope {
    const requiredScope = this.reflector.getAllAndOverride(RequiredScope, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredScope === undefined) {
      this.logger.error('Route protégée sans @RequiredScope.');
      throw new InternalServerErrorException();
    }
    return requiredScope;
  }

  /** Extrait le jeton de la forme exacte `Bearer <jeton>`, schéma insensible à la casse. */
  private readBearerToken(request: Request, response: Response): string {
    const authorizationHeader = request.headers.authorization;
    if (authorizationHeader === undefined) {
      throw this.refuseMissingToken(response);
    }
    const headerSegments = authorizationHeader.split(' ');
    if (headerSegments[0].toLowerCase() !== 'bearer') {
      throw this.refuseMissingToken(response);
    }

    if (headerSegments.length !== 2 || headerSegments[1] === '') {
      throw this.buildRefusal(
        new UnauthorizedException(INVALID_TOKEN_MESSAGE),
        response,
      );
    }
    return headerSegments[1];
  }

  /** Prépare le refus d'une requête sans jeton Bearer : le challenge reste nu, sans code d'erreur. */
  private refuseMissingToken(response: Response): UnauthorizedException {
    response.setHeader('WWW-Authenticate', 'Bearer');
    return new UnauthorizedException(INVALID_TOKEN_MESSAGE);
  }

  /**
   * Ajoute à un refus son challenge `invalid_token` ou `insufficient_scope`.
   * Toute erreur inattendue devient un 500 générique, journalisé sans message ni donnée de l'appelant.
   */
  private buildRefusal(error: unknown, response: Response): HttpException {
    if (error instanceof UnauthorizedException) {
      response.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
      return error;
    }
    if (error instanceof ForbiddenException) {
      response.setHeader(
        'WWW-Authenticate',
        'Bearer error="insufficient_scope"',
      );
      return error;
    }
    if (error instanceof InternalServerErrorException) {
      return error;
    }
    this.logger.error(
      `Erreur inattendue pendant l’authentification (${describeErrorForLog(error)}).`,
    );
    return new InternalServerErrorException();
  }
}
