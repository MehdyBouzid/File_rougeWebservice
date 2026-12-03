import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConsentsAccessGuard } from '../../../../../src/features/consents/guards/consents-access.guard';

describe('ConsentsAccessGuard — fermé tant que JWT n’est pas raccordé', () => {
  it.each([
    ['requête anonyme', {}],
    [
      'Bearer non vérifié',
      { headers: { authorization: 'Bearer non-verifie' } },
    ],
    [
      'identité non vérifiée sur la requête',
      { user: { patientId: 'identite-non-verifiee' } },
    ],
  ])('refuse toute requête : %s', (_label, request) => {
    const response = { setHeader: jest.fn() };
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;

    expect(() => new ConsentsAccessGuard().canActivate(context)).toThrow(
      UnauthorizedException,
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer',
    );
  });
});
