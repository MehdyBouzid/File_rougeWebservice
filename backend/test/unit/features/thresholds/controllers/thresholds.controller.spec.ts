import { NotImplementedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { MeasurementType } from '../../../../../src/common/types/measurement-type.enum';
import { ThresholdsController } from '../../../../../src/features/thresholds/controllers/thresholds.controller';
import {
  type AuthenticatedThresholdRequest,
  ThresholdsAccessGuard,
} from '../../../../../src/features/thresholds/guards/thresholds-access.guard';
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
  } as AuthenticatedThresholdRequest;
  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [ThresholdsController],
      providers: [
        { provide: ThresholdsService, useValue: service },
        ThresholdsAccessGuard,
      ],
    }).compile();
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
    const detail = { seuilId: SEUIL_ID };
    service.getPatientThreshold.mockResolvedValue(detail);
    await expect(
      controller.getPatientThreshold(request, PATIENT_ID, SEUIL_ID),
    ).resolves.toBe(detail);
    expect(service.getPatientThreshold).toHaveBeenCalledWith(
      CAREGIVER_ID,
      PATIENT_ID,
      SEUIL_ID,
    );
  });

  it('construit Location depuis le seuil enregistré après création', async () => {
    const dto = {
      typeMesure: MeasurementType.PAS,
      valeurMin: 0,
      valeurMax: 100,
    };
    const threshold = {
      seuilId: SEUIL_ID,
      patientId: PATIENT_ID,
      ...dto,
      actif: true,
    };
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
  });

  it('transmet le corps brut et If-Match, sans inventer de vérification du cache', async () => {
    const error = new NotImplementedException();
    service.updatePatientThreshold.mockRejectedValue(error);
    const body = { actif: false };
    await expect(
      controller.updatePatientThreshold(
        request,
        PATIENT_ID,
        SEUIL_ID,
        body,
        '"test"',
      ),
    ).rejects.toBe(error);
    expect(service.updatePatientThreshold).toHaveBeenCalledWith(
      CAREGIVER_ID,
      PATIENT_ID,
      SEUIL_ID,
      body,
      '"test"',
    );
  });
});
