import type { DataSource, EntityManager } from 'typeorm';
import { CaregiversService } from '../../../../../src/features/caregivers/services/caregivers.service';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

describe('CaregiversService', () => {
  const manager = {} as EntityManager;
  const repository = {
    canAccessPatient: jest.fn(),
    findRecipientIds: jest.fn(),
    lockActiveConsent: jest.fn(),
  };
  let service: CaregiversService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new CaregiversService(repository, {
      manager,
    } as unknown as DataSource);
  });

  describe('hasAccessToPatient', () => {
    it.each([true, false])(
      'rend le verdict du Repository sur le couple soignant–patient (%s)',
      async (verdict) => {
        repository.canAccessPatient.mockResolvedValue(verdict);

        await expect(
          service.hasAccessToPatient(CAREGIVER_ID, PATIENT_ID),
        ).resolves.toBe(verdict);
        expect(repository.canAccessPatient).toHaveBeenCalledWith(
          manager,
          PATIENT_ID,
          CAREGIVER_ID,
        );
      },
    );

    it.each([
      ['soignant-001', PATIENT_ID],
      [CAREGIVER_ID, 'patient-001'],
    ])(
      'refuse sans requête un identifiant inexploitable (%s, %s)',
      async (caregiverId, patientId) => {
        await expect(
          service.hasAccessToPatient(caregiverId, patientId),
        ).resolves.toBe(false);
        expect(repository.canAccessPatient).not.toHaveBeenCalled();
      },
    );
  });

  describe('getCaregiversForPatient', () => {
    const now = new Date('2026-11-20T10:00:00Z');

    it('délègue au Repository, dans le manager de la transaction fournie', async () => {
      repository.findRecipientIds.mockResolvedValue([CAREGIVER_ID]);

      await expect(
        service.getCaregiversForPatient(manager, PATIENT_ID, now),
      ).resolves.toEqual([CAREGIVER_ID]);
      expect(repository.findRecipientIds).toHaveBeenCalledWith(
        manager,
        PATIENT_ID,
        now,
      );
    });

    it('renvoie une liste vide sans requête pour un patient inexploitable', async () => {
      await expect(
        service.getCaregiversForPatient(manager, 'patient-001', now),
      ).resolves.toEqual([]);
      expect(repository.findRecipientIds).not.toHaveBeenCalled();
    });
  });

  describe('lockActiveConsent', () => {
    it('délègue au Repository, dans le manager de la transaction fournie', async () => {
      repository.lockActiveConsent.mockResolvedValue(true);

      await expect(
        service.lockActiveConsent(manager, CAREGIVER_ID, PATIENT_ID),
      ).resolves.toBe(true);
      expect(repository.lockActiveConsent).toHaveBeenCalledWith(
        manager,
        CAREGIVER_ID,
        PATIENT_ID,
      );
    });
  });
});
