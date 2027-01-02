import {
  ExecutionContext,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthJwtGuard } from '../../../../../src/features/auth-jwt/guards/auth-jwt.guard';
import { RequiredScope } from '../../../../../src/features/auth-jwt/decorators/required-scope.decorator';
import { AuthIdentityService } from '../../../../../src/features/auth-jwt/services/auth-identity.service';
import { JwtVerifierService } from '../../../../../src/features/auth-jwt/services/jwt-verifier.service';

describe('RequiredScope', () => {
  it('pose le scope en métadonnée sur le controller', () => {
    @RequiredScope('soignant')
    class SampleController {}
    const reflector = new Reflector();
    const scope = reflector.get<string>(RequiredScope.KEY, SampleController);
    expect(scope).toBe('soignant');
  });
});

describe('AuthJwtGuard', () => {
  let verifyToken: jest.Mock;
  let resolveAuthorizedUser: jest.Mock;
  let guard: AuthJwtGuard;
  let headers: Record<string, string>;
  let request: { headers: Record<string, string | undefined>; user?: unknown };
  let context: ExecutionContext;

  /** Construit un contexte d'exécution simulé dont la réponse mémorise les en-têtes posés. */
  function buildContext(
    authorization: string | undefined,
    requiredScope: string | undefined,
  ): ExecutionContext {
    headers = {};
    request = { headers: { authorization: authorization } };
    const response = {
      setHeader: (name: string, value: string): void => {
        headers[name] = value;
      },
      hasHeader: (name: string): boolean => {
        return headers[name] !== undefined;
      },
    };
    /** Gestionnaire de route factice, qui porte les métadonnées lues par le Guard. */
    const handler = (): void => {};
    class SampleController {}
    if (requiredScope !== undefined) {
      Reflect.defineMetadata(RequiredScope.KEY, requiredScope, handler);
    }
    return {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
      getHandler: () => handler,
      getClass: () => SampleController,
    } as unknown as ExecutionContext;
  }

  /** Exécute le Guard et retourne l'exception levée, ou null si la route est autorisée. */
  async function runGuard(): Promise<unknown> {
    try {
      await guard.canActivate(context);
    } catch (error) {
      return error;
    }
    return null;
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    verifyToken = jest.fn();
    resolveAuthorizedUser = jest.fn();
    guard = new AuthJwtGuard(
      new Reflector(),
      { verifyToken: verifyToken } as unknown as JwtVerifierService,
      {
        resolveAuthorizedUser: resolveAuthorizedUser,
      } as unknown as AuthIdentityService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('autorise et pose request.user quand tout est valide', async () => {
    context = buildContext('Bearer abc.def.ghi', 'soignant');
    verifyToken.mockResolvedValue({ subject: 'sub-1', scope: 'soignant' });
    resolveAuthorizedUser.mockResolvedValue({ caregiverId: 'c-1' });

    const thrown = await runGuard();

    expect(thrown).toBeNull();
    expect(verifyToken).toHaveBeenCalledWith('abc.def.ghi');
    expect(resolveAuthorizedUser).toHaveBeenCalledWith(
      'sub-1',
      'soignant',
      'soignant',
    );
    expect(request.user).toEqual({ caregiverId: 'c-1' });
  });

  it('accepte le schéma Bearer sans tenir compte de la casse', async () => {
    context = buildContext('bearer abc', 'patient');
    verifyToken.mockResolvedValue({ subject: 'sub-1', scope: 'patient' });
    resolveAuthorizedUser.mockResolvedValue({ patientId: 'p-1' });
    expect(await runGuard()).toBeNull();
  });

  it('répond 401 Bearer sans en-tête Authorization', async () => {
    context = buildContext(undefined, 'soignant');
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(UnauthorizedException);
    expect(headers['WWW-Authenticate']).toBe('Bearer');
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it('répond 401 Bearer pour un autre schéma (Basic)', async () => {
    context = buildContext('Basic dXNlcjpwYXNz', 'soignant');
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(UnauthorizedException);
    expect(headers['WWW-Authenticate']).toBe('Bearer');
  });

  const malformedHeaders = ['Bearer', 'Bearer ', 'Bearer a b', 'Bearer  a'];
  for (const malformedHeader of malformedHeaders) {
    it(`répond 401 invalid_token pour l'en-tête mal formé "${malformedHeader}"`, async () => {
      context = buildContext(malformedHeader, 'soignant');
      const thrown = await runGuard();
      expect(thrown).toBeInstanceOf(UnauthorizedException);
      expect(headers['WWW-Authenticate']).toBe('Bearer error="invalid_token"');
      expect(verifyToken).not.toHaveBeenCalled();
    });
  }

  it('répond 401 invalid_token quand le jeton est refusé', async () => {
    context = buildContext('Bearer abc', 'soignant');
    verifyToken.mockRejectedValue(
      new UnauthorizedException('Authentification requise.'),
    );
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(UnauthorizedException);
    expect(headers['WWW-Authenticate']).toBe('Bearer error="invalid_token"');
    expect(resolveAuthorizedUser).not.toHaveBeenCalled();
  });

  it('répond 401 invalid_token quand le sub n’a pas d’association', async () => {
    context = buildContext('Bearer abc', 'soignant');
    verifyToken.mockResolvedValue({ subject: 'sub-1', scope: 'soignant' });
    resolveAuthorizedUser.mockRejectedValue(
      new UnauthorizedException('Authentification requise.'),
    );
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(UnauthorizedException);
    expect(headers['WWW-Authenticate']).toBe('Bearer error="invalid_token"');
    expect(request.user).toBeUndefined();
  });

  it('répond 403 insufficient_scope quand le scope est insuffisant', async () => {
    context = buildContext('Bearer abc', 'soignant');
    verifyToken.mockResolvedValue({ subject: 'sub-1', scope: 'patient' });
    resolveAuthorizedUser.mockRejectedValue(
      new ForbiddenException('Accès refusé.'),
    );
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(ForbiddenException);
    expect(headers['WWW-Authenticate']).toBe(
      'Bearer error="insufficient_scope"',
    );
    expect(request.user).toBeUndefined();
  });

  // Changement voulu : une erreur inattendue n'est plus déguisée en 401 mais devient un 500 générique.
  it('échoue fermé en 500 générique sur une erreur inattendue, sans fuite ni WWW-Authenticate', async () => {
    context = buildContext('Bearer abc', 'soignant');
    verifyToken.mockResolvedValue({ subject: 'sub-1', scope: 'soignant' });
    resolveAuthorizedUser.mockRejectedValue(
      new Error('connexion base secrète perdue'),
    );
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(InternalServerErrorException);
    expect(
      JSON.stringify((thrown as HttpException).getResponse()),
    ).not.toContain('secrète');
    expect(headers['WWW-Authenticate']).toBeUndefined();
    expect(request.user).toBeUndefined();
  });

  it('journalise uniquement le nom de classe de l’erreur, sans message ni sub ni jeton', async () => {
    const errorLog = jest.spyOn(Logger.prototype, 'error');
    context = buildContext('Bearer jeton-secret', 'soignant');
    verifyToken.mockResolvedValue({ subject: 'sub-secret', scope: 'soignant' });
    resolveAuthorizedUser.mockRejectedValue(new Error('message brut secret'));
    await runGuard();
    expect(errorLog).toHaveBeenCalledTimes(1);
    const logged = String(errorLog.mock.calls[0][0]);
    expect(logged).toContain('Error');
    expect(logged).not.toContain('secret');
  });

  it('relance telle quelle une erreur 500 du service d’identité, sans WWW-Authenticate', async () => {
    context = buildContext('Bearer abc', 'soignant');
    verifyToken.mockResolvedValue({ subject: 'sub-1', scope: 'soignant' });
    const internal = new InternalServerErrorException('incohérente');
    resolveAuthorizedUser.mockRejectedValue(internal);
    const thrown = await runGuard();
    expect(thrown).toBe(internal);
    expect(headers['WWW-Authenticate']).toBeUndefined();
  });

  it('répond 500 générique pour une route protégée sans @RequiredScope, sans WWW-Authenticate', async () => {
    context = buildContext('Bearer abc', undefined);
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(InternalServerErrorException);
    expect(headers['WWW-Authenticate']).toBeUndefined();
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it('répond 500 avant de lire l’en-tête quand la route n’a pas de scope', async () => {
    context = buildContext(undefined, undefined);
    const thrown = await runGuard();
    expect(thrown).toBeInstanceOf(InternalServerErrorException);
    expect(headers['WWW-Authenticate']).toBeUndefined();
  });
});
