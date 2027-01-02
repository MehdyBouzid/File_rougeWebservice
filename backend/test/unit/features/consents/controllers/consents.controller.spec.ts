import { NotFoundException } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { AuthJwtGuard } from '../../../../../src/features/auth-jwt/guards/auth-jwt.guard';
import { ConsentsController } from '../../../../../src/features/consents/controllers/consents.controller';
import type { AuthenticatedPatientRequest } from '../../../../../src/features/auth-jwt/interfaces/authenticated-request.interface';
import { ConsentsService } from '../../../../../src/features/consents/services/consents.service';

describe('ConsentsController — délégation au Service', () => {
  const patientId = '22222222-2222-4222-8222-222222222222';
  const consentId = '33333333-3333-4333-8333-333333333333';
  const authenticatedRequest = {
    user: { patientId },
  } as AuthenticatedPatientRequest;
  const service = { listMyConsents: jest.fn(), withdrawConsent: jest.fn() };
  let controller: ConsentsController;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [ConsentsController],
      providers: [{ provide: ConsentsService, useValue: service }],
    })
      .overrideGuard(AuthJwtGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();
    controller = moduleRef.get(ConsentsController);
  });

  it('utilise l’identité serveur pour consulter les consentements', async () => {
    const list = { items: [] };
    service.listMyConsents.mockResolvedValue(list);
    await expect(controller.listMyConsents(authenticatedRequest)).resolves.toBe(
      list,
    );
    expect(service.listMyConsents).toHaveBeenCalledWith(patientId);
  });

  it('délègue le retrait au Service et prévoit une réponse 204 sans objet retourné', async () => {
    service.withdrawConsent.mockResolvedValue(undefined);
    await expect(
      controller.withdrawConsent(authenticatedRequest, consentId),
    ).resolves.toBeUndefined();
    expect(service.withdrawConsent).toHaveBeenCalledWith(patientId, consentId);
    const handler = Reflect.get(
      ConsentsController.prototype,
      'withdrawConsent',
    ) as object;
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(204);
  });

  it('laisse remonter un consentement introuvable', async () => {
    const error = new NotFoundException('Consentement introuvable.');
    service.withdrawConsent.mockRejectedValue(error);
    await expect(
      controller.withdrawConsent(authenticatedRequest, consentId),
    ).rejects.toBe(error);
  });
});
