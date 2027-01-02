import { Test } from '@nestjs/testing';
import { AuthJwtGuard } from '../../../../../src/features/auth-jwt/guards/auth-jwt.guard';
import type { Response } from 'express';
import { createEtag } from '../../../../../src/common/cache/etag.util';
import { MeasurementType } from '../../../../../src/common/types/measurement-type.enum';
import { ThresholdsController } from '../../../../../src/features/thresholds/controllers/thresholds.controller';
import type { AuthenticatedCaregiverRequest } from '../../../../../src/features/auth-jwt/interfaces/authenticated-request.interface';
import { ThresholdsService } from '../../../../../src/features/thresholds/services/thresholds.service';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const SEUIL_ID = '33333333-3333-4333-8333-333333333333';

// Appels unitaires directs : la protection HTTP est vérifiée séparément, sans désactiver le Guard.
describe('ThresholdsController', () => {
  let controller: ThresholdsController;
  const service = {
    listPatientThresholds: jest.fn(),
    getPatientThreshold: jest.fn(),
    createPatientThreshold: jest.fn(),
    updatePatientThreshold: jest.fn(),
  };
  const request = {
    user: { caregiverId: CAREGIVER_ID },
  } as AuthenticatedCaregiverRequest;
  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [ThresholdsController],
      providers: [{ provide: ThresholdsService, useValue: service }],
    })
      .overrideGuard(AuthJwtGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();
    controller = moduleRef.get(ThresholdsController);
  });

  it('délègue la liste avec le patient du chemin et l’identité serveur', async () => {
    const list = { items: [] };
    service.listPatientThresholds.mockResolvedValue(list);
    await expect(
      controller.listPatientThresholds(request, PATIENT_ID),
    ).resolves.toBe(list);
    expect(service.listPatientThresholds).toHaveBeenCalledWith(
      CAREGIVER_ID,
      PATIENT_ID,
    );
  });

  it('délègue le détail sans modifier la réponse', async () => {
    const detail = {
      seuilId: SEUIL_ID,
      patientId: PATIENT_ID,
      typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
      valeurMin: 60,
      valeurMax: 100,
      actif: true,
    };
    service.getPatientThreshold.mockResolvedValue(detail);
    const response = { setHeader: jest.fn(), status: jest.fn() };
    await expect(
      controller.getPatientThreshold(
        request,
        PATIENT_ID,
        SEUIL_ID,
        undefined,
        response as unknown as Response,
      ),
    ).resolves.toBe(detail);
    expect(service.getPatientThreshold).toHaveBeenCalledWith(
      CAREGIVER_ID,
      PATIENT_ID,
      SEUIL_ID,
    );
    expect(response.setHeader).toHaveBeenCalledWith('ETag', createEtag(detail));
    expect(response.status).not.toHaveBeenCalled();
  });

  it('renvoie 304 sans représentation si If-None-Match correspond', async () => {
    const detail = {
      seuilId: SEUIL_ID,
      patientId: PATIENT_ID,
      typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
      valeurMin: 60,
      valeurMax: 100,
      actif: true,
    };
    const etag = createEtag(detail);
    service.getPatientThreshold.mockResolvedValue(detail);
    const response = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
    };

    await expect(
      controller.getPatientThreshold(
        request,
        PATIENT_ID,
        SEUIL_ID,
        etag,
        response as unknown as Response,
      ),
    ).resolves.toBeUndefined();
    expect(response.setHeader).toHaveBeenCalledWith('ETag', etag);
    expect(response.status).toHaveBeenCalledWith(304);
  });

  it('construit Location depuis le seuil enregistré après création', async () => {
    const dto = {
      typeMesure: MeasurementType.PAS,
      valeurMin: 0,
      valeurMax: 100,
    };
    const threshold = Object.assign(
      { seuilId: SEUIL_ID, patientId: PATIENT_ID, actif: true },
      dto,
    );
    service.createPatientThreshold.mockResolvedValue(threshold);
    const response = { setHeader: jest.fn() };
    await expect(
      controller.createPatientThreshold(
        request,
        PATIENT_ID,
        dto,
        response as unknown as Response,
      ),
    ).resolves.toBe(threshold);
    expect(service.createPatientThreshold).toHaveBeenCalledWith(
      CAREGIVER_ID,
      PATIENT_ID,
      dto,
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Location',
      `/patients/${PATIENT_ID}/seuils/${SEUIL_ID}`,
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'ETag',
      createEtag(threshold),
    );
  });

  it('transmet If-Match et renvoie l’ETag du seuil modifié', async () => {
    const body = { actif: false };
    const updatedThreshold = {
      seuilId: SEUIL_ID,
      patientId: PATIENT_ID,
      typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
      valeurMin: 60,
      valeurMax: 100,
      actif: false,
    };
    const response = { setHeader: jest.fn() };
    service.updatePatientThreshold.mockResolvedValue(updatedThreshold);
    await expect(
      controller.updatePatientThreshold(
        request,
        PATIENT_ID,
        SEUIL_ID,
        body,
        '"test"',
        response as unknown as Response,
      ),
    ).resolves.toBe(updatedThreshold);
    expect(service.updatePatientThreshold).toHaveBeenCalledWith(
      CAREGIVER_ID,
      PATIENT_ID,
      SEUIL_ID,
      body,
      '"test"',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'ETag',
      createEtag(updatedThreshold),
    );
  });
});
