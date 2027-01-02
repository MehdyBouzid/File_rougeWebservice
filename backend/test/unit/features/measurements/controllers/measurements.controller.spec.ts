import type { Response } from 'express';
import type { AuthenticatedPatientRequest } from '../../../../../src/features/auth-jwt/interfaces/authenticated-request.interface';
import type { MeasurementsService } from '../../../../../src/features/measurements/services/measurements.service';
import { MeasurementsController } from '../../../../../src/features/measurements/controllers/measurements.controller';

describe('MeasurementsController', () => {
  it('définit l’en-tête Location lors de POST /measurements', async () => {
    const receipt = {
      batchId: 'lot-001',
      patientId: '22222222-2222-4222-8222-222222222222',
      count: 1,
    };
    const ingestBatch = jest.fn().mockResolvedValue(receipt);
    const service = {
      ingestBatch: ingestBatch,
      listPatientMeasurements: jest.fn(),
    } as unknown as MeasurementsService;

    const controller = new MeasurementsController(service);
    const setHeader = jest.fn();
    const response = { setHeader } as unknown as Response;

    const request = {
      user: { patientId: receipt.patientId },
    } as AuthenticatedPatientRequest;

    const result = await controller.ingestMeasurements(
      request,
      {
        patientId: receipt.patientId,
        batchId: receipt.batchId,
        measurements: [
          {
            horodatage: '2026-11-19T10:00:00Z',
            frequenceCardiaque: 75,
            spo2: 98,
            pas: 120,
          },
        ],
      },
      response,
    );

    expect(result).toEqual(receipt);
    expect(ingestBatch).toHaveBeenCalledWith(
      receipt.patientId,
      expect.objectContaining({ batchId: receipt.batchId }),
    );
    expect(setHeader).toHaveBeenCalledWith('Location', '/measurements/lot-001');
  });
});
