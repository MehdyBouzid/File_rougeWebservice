import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { type DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import type { AlertsService } from '../../../../../src/features/alerts/services/alerts.service';
import type { CaregiversService } from '../../../../../src/features/caregivers/services/caregivers.service';
import type { Measurement } from '../../../../../src/features/measurements/entities/measurement.entity';
import type { MeasurementsRepository } from '../../../../../src/features/measurements/repositories/measurements.repository';
import { MeasurementsService } from '../../../../../src/features/measurements/services/measurements.service';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';

describe('MeasurementsService', () => {
  const manager = {} as EntityManager;
  const repository = {
    patientExists: jest.fn(),
    registerBatch: jest.fn(),
    saveAll: jest.fn(),
    listForPatient: jest.fn(),
  };
  const caregiversService = { hasAccessToPatient: jest.fn() };
  const alertsService = {
    evaluateMeasurementsAndCreateAlerts: jest.fn(),
    notifyCaregiversOfNewAlerts: jest.fn(),
  };
  const transaction = jest.fn();
  let service: MeasurementsService;

  beforeEach(() => {
    jest.resetAllMocks();
    transaction.mockImplementation(
      (work: (value: EntityManager) => Promise<unknown>) => work(manager),
    );
    alertsService.evaluateMeasurementsAndCreateAlerts.mockResolvedValue({
      createdAlertIds: [],
      recipientCaregiverIds: [],
    });
    service = new MeasurementsService(
      repository as unknown as MeasurementsRepository,
      { transaction } as unknown as DataSource,
      caregiversService as unknown as CaregiversService,
      alertsService as unknown as AlertsService,
    );
  });

  describe('ingestBatch', () => {
    const validDto = {
      patientId: PATIENT_ID,
      batchId: 'lot-001',
      measurements: [
        {
          horodatage: '2026-11-19T10:00:00Z',
          frequenceCardiaque: 75,
          spo2: 98,
          pas: 120,
        },
      ],
    };
    const saved = [{ idMesure: 'm1' }] as Measurement[];
    const databaseError = (code: string) =>
      new QueryFailedError(
        'INSERT',
        [],
        Object.assign(new Error('SQL'), { code }),
      );

    beforeEach(() => {
      repository.patientExists.mockResolvedValue(true);
      repository.saveAll.mockResolvedValue(saved);
    });

    it('traduit un dépassement SQL en 400 sans évaluer ni notifier les alertes', async () => {
      repository.saveAll.mockRejectedValue(databaseError('22003'));
      await expect(service.ingestBatch(PATIENT_ID, validDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(
        alertsService.evaluateMeasurementsAndCreateAlerts,
      ).not.toHaveBeenCalled();
      expect(alertsService.notifyCaregiversOfNewAlerts).not.toHaveBeenCalled();
    });
    it('renvoie 404 sans transaction si patientId n’est pas un UUID', async () => {
      await expect(
        service.ingestBatch(PATIENT_ID, {
          patientId: 'invalide',
          batchId: validDto.batchId,
          measurements: validDto.measurements,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('renvoie 404 sans transaction ni écriture pour un autre patient que celui de la montre', async () => {
      await expect(
        service.ingestBatch('33333333-3333-4333-8333-333333333333', validDto),
      ).rejects.toThrow(new NotFoundException('Patient introuvable.'));
      expect(transaction).not.toHaveBeenCalled();
      expect(repository.registerBatch).not.toHaveBeenCalled();
      expect(repository.saveAll).not.toHaveBeenCalled();
      expect(alertsService.notifyCaregiversOfNewAlerts).not.toHaveBeenCalled();
    });

    it('accepte le patient de la montre écrit en majuscules', async () => {
      const watchPatientId = 'abcdefab-2222-4222-8222-abcdefabcdef';
      const upperCaseDto = {
        patientId: watchPatientId.toUpperCase(),
        batchId: validDto.batchId,
        measurements: validDto.measurements,
      };

      await expect(
        service.ingestBatch(watchPatientId, upperCaseDto),
      ).resolves.toMatchObject({ count: 1 });
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(repository.saveAll).toHaveBeenCalledTimes(1);
    });

    it('renvoie 404 si le patient n’existe pas, sans enregistrer le lot', async () => {
      repository.patientExists.mockResolvedValue(false);

      await expect(service.ingestBatch(PATIENT_ID, validDto)).rejects.toThrow(
        NotFoundException,
      );
      expect(repository.registerBatch).not.toHaveBeenCalled();
    });

    it('renvoie 409 si le batchId existe déjà, sans enregistrer de mesure', async () => {
      repository.registerBatch.mockRejectedValue(databaseError('23505'));

      await expect(service.ingestBatch(PATIENT_ID, validDto)).rejects.toThrow(
        ConflictException,
      );
      expect(repository.saveAll).not.toHaveBeenCalled();
    });

    it('ne transforme pas une autre erreur PostgreSQL en doublon de lot', async () => {
      const error = databaseError('23503');
      repository.registerBatch.mockRejectedValue(error);

      await expect(service.ingestBatch(PATIENT_ID, validDto)).rejects.toBe(
        error,
      );
    });

    it('propage une autre erreur d’enregistrement du lot', async () => {
      const error = new Error('connexion perdue');
      repository.registerBatch.mockRejectedValue(error);

      await expect(service.ingestBatch(PATIENT_ID, validDto)).rejects.toBe(
        error,
      );
    });

    it('rattache chaque mesure au patient du lot, avec un identifiant serveur', async () => {
      await service.ingestBatch(PATIENT_ID, validDto);

      const [savedManager, [measurement]] = repository.saveAll.mock
        .calls[0] as [EntityManager, Array<Record<string, unknown>>];
      expect(savedManager).toBe(manager);
      expect(measurement.idMesure).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(measurement).toMatchObject({
        idPatient: PATIENT_ID,
        horodatage: new Date('2026-11-19T10:00:00Z'),
        frequenceCardiaque: 75,
        spo2: 98,
        pas: 120,
      });
    });

    it('enregistre le lot et les mesures, puis évalue les seuils dans la même transaction', async () => {
      await expect(service.ingestBatch(PATIENT_ID, validDto)).resolves.toEqual({
        batchId: 'lot-001',
        patientId: PATIENT_ID,
        count: 1,
      });

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(repository.registerBatch).toHaveBeenCalledWith(
        manager,
        'lot-001',
        PATIENT_ID,
      );
      expect(
        alertsService.evaluateMeasurementsAndCreateAlerts,
      ).toHaveBeenCalledWith(manager, PATIENT_ID, saved);
    });

    it('annule tout, sans notification, si l’évaluation des seuils échoue', async () => {
      const error = new Error('évaluation impossible');
      alertsService.evaluateMeasurementsAndCreateAlerts.mockRejectedValue(
        error,
      );

      await expect(service.ingestBatch(PATIENT_ID, validDto)).rejects.toBe(
        error,
      );
      expect(alertsService.notifyCaregiversOfNewAlerts).not.toHaveBeenCalled();
    });

    it('notifie après la transaction, avec les destinataires et le nombre d’alertes créées', async () => {
      alertsService.evaluateMeasurementsAndCreateAlerts.mockResolvedValue({
        createdAlertIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
        recipientCaregiverIds: [CAREGIVER_ID],
      });

      await service.ingestBatch(PATIENT_ID, validDto);

      expect(alertsService.notifyCaregiversOfNewAlerts).toHaveBeenCalledWith(
        [CAREGIVER_ID],
        1,
      );
      expect(transaction.mock.invocationCallOrder[0]).toBeLessThan(
        alertsService.notifyCaregiversOfNewAlerts.mock.invocationCallOrder[0],
      );
    });
  });

  describe('listPatientMeasurements', () => {
    const outOfOrder = {
      startDate: '2026-11-20T00:00:00Z',
      endDate: '2026-11-19T00:00:00Z',
    };

    it('renvoie 400 si startDate est postérieure à endDate', async () => {
      caregiversService.hasAccessToPatient.mockResolvedValue(true);

      await expect(
        service.listPatientMeasurements(CAREGIVER_ID, PATIENT_ID, outOfOrder),
      ).rejects.toThrow(BadRequestException);
    });

    it('renvoie 404 sans suivi ni consentement actif, avant de valider la période', async () => {
      caregiversService.hasAccessToPatient.mockResolvedValue(false);

      await expect(
        service.listPatientMeasurements(CAREGIVER_ID, PATIENT_ID, outOfOrder),
      ).rejects.toThrow(NotFoundException);
      expect(caregiversService.hasAccessToPatient).toHaveBeenCalledWith(
        CAREGIVER_ID,
        PATIENT_ID,
      );
      expect(repository.listForPatient).not.toHaveBeenCalled();
    });

    it('renvoie 404 sans contrôle d’accès ni requête pour un patientId mal formé', async () => {
      await expect(
        service.listPatientMeasurements(CAREGIVER_ID, 'patient-001', {}),
      ).rejects.toThrow(NotFoundException);
      expect(caregiversService.hasAccessToPatient).not.toHaveBeenCalled();
    });

    it('renvoie le même 404 pour un patient inaccessible et pour un patientId mal formé', async () => {
      caregiversService.hasAccessToPatient.mockResolvedValue(false);

      const inaccessible = await service
        .listPatientMeasurements(CAREGIVER_ID, PATIENT_ID, {})
        .catch((error: unknown) => error);
      const malformed = await service
        .listPatientMeasurements(CAREGIVER_ID, 'patient-001', {})
        .catch((error: unknown) => error);

      expect(inaccessible).toBeInstanceOf(NotFoundException);
      expect(malformed).toBeInstanceOf(NotFoundException);
      expect((inaccessible as NotFoundException).getResponse()).toEqual(
        (malformed as NotFoundException).getResponse(),
      );
    });

    it('transmet la période et la pagination, avec page 0 et size 50 par défaut', async () => {
      caregiversService.hasAccessToPatient.mockResolvedValue(true);
      repository.listForPatient.mockResolvedValue([[], 0]);

      await service.listPatientMeasurements(CAREGIVER_ID, PATIENT_ID, {
        startDate: '2026-11-19T00:00:00Z',
      });

      expect(repository.listForPatient).toHaveBeenCalledWith(
        PATIENT_ID,
        new Date('2026-11-19T00:00:00Z'),
        undefined,
        0,
        50,
      );
    });

    it('retourne les mesures paginées avec métadonnées et links', async () => {
      caregiversService.hasAccessToPatient.mockResolvedValue(true);
      repository.listForPatient.mockResolvedValue([
        [
          {
            idMesure: 'm1',
            horodatage: new Date('2026-11-19T10:00:00Z'),
            frequenceCardiaque: 75,
            spo2: 98,
            pas: 120,
            idPatient: PATIENT_ID,
          },
        ],
        51,
      ]);

      const page = await service.listPatientMeasurements(
        CAREGIVER_ID,
        PATIENT_ID,
        { page: 0, size: 50 },
      );

      expect(page).toEqual({
        items: [
          {
            horodatage: '2026-11-19T10:00:00.000Z',
            frequenceCardiaque: 75,
            spo2: 98,
            pas: 120,
          },
        ],
        page: 0,
        size: 50,
        totalItems: 51,
        totalPages: 2,
        links: {
          self: `/patients/${PATIENT_ID}/measurements?page=0&size=50`,
          next: `/patients/${PATIENT_ID}/measurements?page=1&size=50`,
          prev: null,
        },
      });
    });

    it('conserve les filtres de période dans les liens et renvoie une page vide', async () => {
      caregiversService.hasAccessToPatient.mockResolvedValue(true);
      repository.listForPatient.mockResolvedValue([[], 0]);

      const page = await service.listPatientMeasurements(
        CAREGIVER_ID,
        PATIENT_ID,
        { startDate: '2026-11-19T00:00:00Z' },
      );

      expect(page).toMatchObject({ items: [], totalItems: 0, totalPages: 0 });
      expect(page.links.self).toContain('startDate=2026-11-19T00%3A00%3A00Z');
      expect(page.links).toMatchObject({ next: null, prev: null });
    });
  });
});
