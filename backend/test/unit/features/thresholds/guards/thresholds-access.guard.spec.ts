import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ThresholdsAccessGuard } from '../../../../../src/features/thresholds/guards/thresholds-access.guard';

describe('ThresholdsAccessGuard', () => {
  it('refuse l’accès par défaut avec un challenge Bearer', () => {
    const response = { setHeader: jest.fn() };
    const context = {
      switchToHttp: () => ({ getResponse: () => response }),
    } as unknown as ExecutionContext;
    expect(() => new ThresholdsAccessGuard().canActivate(context)).toThrow(
      UnauthorizedException,
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer',
    );
  });
});
