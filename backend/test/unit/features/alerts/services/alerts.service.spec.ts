import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { MeasurementType } from '../../../../../src/common/types/measurement-type.enum';
import {
  type Alert,
  AlertStatus,
} from '../../../../../src/features/alerts/entities/alert.entity';
import type { AlertsRepository } from '../../../../../src/features/alerts/repositories/alerts.repository';
import { AlertsService } from '../../../../../src/features/alerts/services/alerts.service';
import type { CaregiversService } from '../../../../../src/features/caregivers/services/caregivers.service';
import type { Measurement } from '../../../../../src/features/measurements/entities/measurement.entity';
import type { Threshold } from '../../../../../src/features/thresholds/entities/threshold.entity';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const ALERT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const THRESHOLD_FC_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const THRESHOLD_SPO2_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MEASUREMENT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const threshold = (
  idSeuil: string,
  typeMesure: MeasurementType,
  valeurMin: number,
  valeurMax: number,
) => ({ idSeuil, typeMesure, valeurMin, valeurMax }) as Threshold;

const measurement = {
  idMesure: MEASUREMENT_ID,
  frequenceCardiaque: 125,
  spo2: 88,
  pas: 50,
  idPatient: PATIENT_ID,
} as Measurement;

// Alerte telle que la lit le Repository : mesure et seuil chargés avec les seules colonnes utiles.
const alertRead = (typeMesure = MeasurementType.FREQUENCE_CARDIAQUE) =>
  ({
    idAlerte: ALERT_ID,
    horodatage: new Date('2026-11-20T10:00:00Z'),
    valeurSeuil: 110,
    statut: AlertStatus.ACTIVE,
    mesure: {
      idPatient: PATIENT_ID,
      frequenceCardiaque: 125,
      spo2: 98,
      pas: 40,
      patient: { nom: 'Exemple', prenom: null },
    },
    seuil: { typeMesure },
  }) as unknown as Alert;

describe('AlertsService', () => {
  const manager = {} as EntityManager;
  const repository = {
    findActiveThresholds: jest.fn(),
    insertAll: jest.fn(),
    addRecipients: jest.fn(),
    listAccessible: jest.fn(),
    findAccessible: jest.fn(),
    updateStatusIfActive: jest.fn(),
  };
  const caregiversService = {
    getCaregiversForPatient: jest.fn(),
    lockActiveConsent: jest.fn(),
  };
  const transaction = jest.fn();
  let service: AlertsService;

  beforeEach(() => {
    jest.resetAllMocks();
    caregiversService.getCaregiversForPatient.mockResolvedValue([CAREGIVER_ID]);
    transaction.mockImplementation(
      (work: (value: EntityManager) => Promise<unknown>) => work(manager),
    );
    service = new AlertsService(
      repository as unknown as AlertsRepository,
      { transaction } as unknown as DataSource,
      caregiversService as unknown as CaregiversService,
    );
  });

  describe('evaluateMeasurementsAndCreateAlerts', () => {
    const evaluate = () =>
      service.evaluateMeasurementsAndCreateAlerts(manager, PATIENT_ID, [
        measurement,
      ]);

    it('ne crée aucune alerte si les valeurs sont dans l’intervalle (bornes incluses)', async () => {
      repository.findActiveThresholds.mockResolvedValue([
        threshold(
          THRESHOLD_FC_ID,
          MeasurementType.FREQUENCE_CARDIAQUE,
          60,
          125,
        ),
        threshold(THRESHOLD_SPO2_ID, MeasurementType.SPO2, 88, 100),
      ]);

      await expect(evaluate()).resolves.toEqual({
        createdAlertIds: [],
        recipientCaregiverIds: [],
      });
      expect(repository.insertAll).not.toHaveBeenCalled();
      expect(caregiversService.getCaregiversForPatient).not.toHaveBeenCalled();
    });

    it('ne crée rien sans seuil actif', async () => {
      repository.findActiveThresholds.mockResolvedValue([]);

      await expect(evaluate()).resolves.toEqual({
        createdAlertIds: [],
        recipientCaregiverIds: [],
      });
      expect(repository.insertAll).not.toHaveBeenCalled();
    });

    it('crée une alerte ACTIVE par seuil dépassé, avec la borne franchie', async () => {
      repository.findActiveThresholds.mockResolvedValue([
        threshold(
          THRESHOLD_FC_ID,
          MeasurementType.FREQUENCE_CARDIAQUE,
          60,
          110,
        ),
        threshold(THRESHOLD_SPO2_ID, MeasurementType.SPO2, 92, 100),
      ]);

      const result = await evaluate();

      expect(repository.findActiveThresholds).toHaveBeenCalledWith(
        manager,
        PATIENT_ID,
      );
      expect(repository.insertAll).toHaveBeenCalledWith(manager, [
        expect.objectContaining({
          valeurSeuil: 110,
          statut: AlertStatus.ACTIVE,
          idMesure: MEASUREMENT_ID,
          idSeuil: THRESHOLD_FC_ID,
        }),
        expect.objectContaining({
          valeurSeuil: 92,
          statut: AlertStatus.ACTIVE,
          idMesure: MEASUREMENT_ID,
          idSeuil: THRESHOLD_SPO2_ID,
        }),
      ]);
      expect(result.createdAlertIds).toHaveLength(2);
    });

    it('crée une alerte par mesure en dépassement', async () => {
      repository.findActiveThresholds.mockResolvedValue([
        threshold(
          THRESHOLD_FC_ID,
          MeasurementType.FREQUENCE_CARDIAQUE,
          60,
          110,
        ),
      ]);

      const result = await service.evaluateMeasurementsAndCreateAlerts(
        manager,
        PATIENT_ID,
        [
          measurement,
          { ...measurement, idMesure: 'autre', frequenceCardiaque: 70 },
          { ...measurement, idMesure: 'basse', frequenceCardiaque: 40 },
        ],
      );

      const [, saved] = repository.insertAll.mock.calls[0] as [
        EntityManager,
        Array<{ idMesure: string; valeurSeuil: number }>,
      ];
      expect(
        saved.map(({ idMesure, valeurSeuil }) => [idMesure, valeurSeuil]),
      ).toEqual([
        [MEASUREMENT_ID, 110],
        ['basse', 60],
      ]);
      expect(result.createdAlertIds).toHaveLength(2);
    });

    it('relie chaque alerte aux soignants autorisés à l’instant de sa création', async () => {
      repository.findActiveThresholds.mockResolvedValue([
        threshold(
          THRESHOLD_FC_ID,
          MeasurementType.FREQUENCE_CARDIAQUE,
          60,
          110,
        ),
        threshold(THRESHOLD_SPO2_ID, MeasurementType.SPO2, 92, 100),
      ]);
      caregiversService.getCaregiversForPatient.mockResolvedValue([
        CAREGIVER_ID,
        'autre-soignant',
      ]);

      const result = await evaluate();

      const [, saved] = repository.insertAll.mock.calls[0] as [
        EntityManager,
        Array<{ idAlerte: string; horodatage: Date }>,
      ];
      expect(caregiversService.getCaregiversForPatient).toHaveBeenCalledWith(
        manager,
        PATIENT_ID,
        saved[0].horodatage,
      );
      expect(repository.addRecipients).toHaveBeenCalledWith(manager, [
        { idAlerte: saved[0].idAlerte, idSoignant: CAREGIVER_ID },
        { idAlerte: saved[0].idAlerte, idSoignant: 'autre-soignant' },
        { idAlerte: saved[1].idAlerte, idSoignant: CAREGIVER_ID },
        { idAlerte: saved[1].idAlerte, idSoignant: 'autre-soignant' },
      ]);
      expect(result.createdAlertIds).toEqual([
        saved[0].idAlerte,
        saved[1].idAlerte,
      ]);
      expect(result.recipientCaregiverIds).toEqual([
        CAREGIVER_ID,
        'autre-soignant',
      ]);
    });

    it('crée l’alerte même sans destinataire autorisé', async () => {
      repository.findActiveThresholds.mockResolvedValue([
        threshold(
          THRESHOLD_FC_ID,
          MeasurementType.FREQUENCE_CARDIAQUE,
          60,
          110,
        ),
      ]);
      caregiversService.getCaregiversForPatient.mockResolvedValue([]);

      const result = await evaluate();

      expect(result.createdAlertIds).toHaveLength(1);
      expect(result.recipientCaregiverIds).toEqual([]);
      expect(repository.addRecipients).toHaveBeenCalledWith(manager, []);
    });
  });

  describe('listAlerts', () => {
    it('renvoie 400 si startDate > endDate', async () => {
      await expect(
        service.listAlerts(CAREGIVER_ID, {
          startDate: '2026-11-25T00:00:00Z',
          endDate: '2026-11-20T00:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it.each([
      ['soignant inexploitable', 'soignant-001', {}],
      ['filtre patientId invalide', CAREGIVER_ID, { patientId: 'patient-001' }],
    ])(
      'renvoie une liste vide en 200 sans requête : %s',
      async (_label, caregiverId, query) => {
        const page = await service.listAlerts(caregiverId, query);

        expect(page).toMatchObject({
          items: [],
          page: 0,
          size: 50,
          totalItems: 0,
          totalPages: 0,
          links: { next: null, prev: null },
        });
        expect(repository.listAccessible).not.toHaveBeenCalled();
      },
    );

    it('conserve le filtre patientId invalide dans le lien self', async () => {
      const page = await service.listAlerts(CAREGIVER_ID, {
        patientId: 'patient-inexistant',
      });

      expect(page.links.self).toBe(
        '/alerts?patientId=patient-inexistant&page=0&size=50',
      );
    });

    it('transmet les filtres et la pagination du soignant, avec page 0 et size 50 par défaut', async () => {
      repository.listAccessible.mockResolvedValue([[], 0]);

      await service.listAlerts(CAREGIVER_ID, {
        patientId: PATIENT_ID,
        status: AlertStatus.ACTIVE,
        startDate: '2026-11-01T00:00:00Z',
      });

      expect(repository.listAccessible).toHaveBeenCalledWith(
        CAREGIVER_ID,
        {
          patientId: PATIENT_ID,
          status: AlertStatus.ACTIVE,
          start: new Date('2026-11-01T00:00:00Z'),
          end: undefined,
        },
        0,
        50,
      );
    });

    it('retourne AlertPage avec AlertSummary sans valeurMesuree ni valeurSeuil', async () => {
      repository.listAccessible.mockResolvedValue([[alertRead()], 51]);

      const page = await service.listAlerts(CAREGIVER_ID, {
        status: AlertStatus.ACTIVE,
        page: 0,
        size: 50,
      });

      expect(page).toEqual({
        items: [
          {
            alertId: ALERT_ID,
            patientId: PATIENT_ID,
            nomPatient: 'Exemple',
            prenomPatient: '',
            typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
            horodatage: '2026-11-20T10:00:00.000Z',
            statut: AlertStatus.ACTIVE,
          },
        ],
        page: 0,
        size: 50,
        totalItems: 51,
        totalPages: 2,
        links: {
          self: '/alerts?status=ACTIVE&page=0&size=50',
          next: '/alerts?status=ACTIVE&page=1&size=50',
          prev: null,
        },
      });
    });
  });

  describe('getAlertDetail', () => {
    it('renvoie 404 si l’alerte n’est pas accessible', async () => {
      repository.findAccessible.mockResolvedValue(null);

      await expect(
        service.getAlertDetail(CAREGIVER_ID, ALERT_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it.each([
      ['soignant-001', ALERT_ID],
      [CAREGIVER_ID, 'alerte-001'],
    ])(
      'renvoie 404 sans requête pour un identifiant inexploitable (%s, %s)',
      async (caregiverId, alertId) => {
        await expect(
          service.getAlertDetail(caregiverId, alertId),
        ).rejects.toThrow(NotFoundException);
        expect(repository.findAccessible).not.toHaveBeenCalled();
      },
    );

    it('retourne AlertDetail sans identifiant de mesure ni de seuil', async () => {
      repository.findAccessible.mockResolvedValue(alertRead());

      await expect(
        service.getAlertDetail(CAREGIVER_ID, ALERT_ID),
      ).resolves.toEqual({
        alertId: ALERT_ID,
        patientId: PATIENT_ID,
        typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
        valeurMesuree: 125,
        valeurSeuil: 110,
        statut: AlertStatus.ACTIVE,
        horodatage: '2026-11-20T10:00:00.000Z',
      });
      expect(repository.findAccessible).toHaveBeenCalledWith(
        CAREGIVER_ID,
        ALERT_ID,
      );
    });

    it.each([
      [MeasurementType.FREQUENCE_CARDIAQUE, 125],
      [MeasurementType.SPO2, 98],
      [MeasurementType.PAS, 40],
    ])(
      'expose comme valeurMesuree la valeur surveillée par le seuil (%s)',
      async (typeMesure, expected) => {
        repository.findAccessible.mockResolvedValue(alertRead(typeMesure));

        const detail = await service.getAlertDetail(CAREGIVER_ID, ALERT_ID);

        expect(detail.valeurMesuree).toBe(expected);
      },
    );
  });

  describe('acknowledgeAlert', () => {
    const acknowledge = () =>
      service.acknowledgeAlert(CAREGIVER_ID, ALERT_ID, {
        statut: AlertStatus.TRAITEE,
      });

    beforeEach(() => {
      repository.findAccessible.mockResolvedValue(alertRead());
      caregiversService.lockActiveConsent.mockResolvedValue(true);
      repository.updateStatusIfActive.mockResolvedValue(true);
    });

    it('renvoie 404 si l’alerte n’est pas accessible, sans verrou ni écriture', async () => {
      repository.findAccessible.mockResolvedValue(null);

      await expect(acknowledge()).rejects.toThrow(NotFoundException);
      expect(caregiversService.lockActiveConsent).not.toHaveBeenCalled();
      expect(repository.updateStatusIfActive).not.toHaveBeenCalled();
    });

    it('renvoie 404 sans requête pour un identifiant inexploitable', async () => {
      await expect(
        service.acknowledgeAlert('soignant-001', ALERT_ID, {
          statut: AlertStatus.TRAITEE,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(repository.findAccessible).not.toHaveBeenCalled();
    });

    it('renvoie 404 sans écrire si le consentement a été retiré avant le verrou', async () => {
      caregiversService.lockActiveConsent.mockResolvedValue(false);

      await expect(acknowledge()).rejects.toThrow(NotFoundException);
      expect(repository.updateStatusIfActive).not.toHaveBeenCalled();
    });

    it('renvoie 409 si l’alerte n’est plus ACTIVE au moment de l’écriture', async () => {
      repository.updateStatusIfActive.mockResolvedValue(false);

      await expect(acknowledge()).rejects.toThrow(ConflictException);
    });

    it('verrouille le consentement du patient, puis passe l’alerte à TRAITEE, dans la même transaction', async () => {
      await expect(acknowledge()).resolves.toEqual({
        alertId: ALERT_ID,
        patientId: PATIENT_ID,
        typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
        valeurMesuree: 125,
        valeurSeuil: 110,
        statut: AlertStatus.TRAITEE,
        horodatage: '2026-11-20T10:00:00.000Z',
      });

      expect(repository.findAccessible).toHaveBeenCalledWith(
        CAREGIVER_ID,
        ALERT_ID,
        manager,
      );
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(caregiversService.lockActiveConsent).toHaveBeenCalledWith(
        manager,
        CAREGIVER_ID,
        PATIENT_ID,
      );
      expect(repository.updateStatusIfActive).toHaveBeenCalledWith(
        manager,
        ALERT_ID,
        AlertStatus.TRAITEE,
      );
      expect(
        caregiversService.lockActiveConsent.mock.invocationCallOrder[0],
      ).toBeLessThan(
        repository.updateStatusIfActive.mock.invocationCallOrder[0],
      );
    });
  });
});
