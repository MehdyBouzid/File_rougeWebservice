import { NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import type { ConsentsRepository } from '../../../../../src/features/consents/repositories/consents.repository';
import { ConsentsService } from '../../../../../src/features/consents/services/consents.service';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const CONSENT_ID = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-01T10:00:00Z');

describe('ConsentsService', () => {
  const repository = {
    listForPatient: jest.fn(),
    findForPatientForUpdate: jest.fn(),
    recordWithdrawal: jest.fn(),
  };
  const manager = {} as EntityManager;
  const transaction = jest.fn();
  let service: ConsentsService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    jest.resetAllMocks();
    transaction.mockImplementation(
      (operation: (value: EntityManager) => Promise<void>) =>
        operation(manager),
    );
    service = new ConsentsService(
      repository as unknown as ConsentsRepository,
      { transaction } as unknown as DataSource,
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('listMyConsents', () => {
    it('limite la lecture au patient et construit une liste minimale avec états calculés', async () => {
      repository.listForPatient.mockResolvedValue([
        {
          idConsentement: CONSENT_ID,
          dateDebut: new Date('2026-11-01T10:00:00Z'),
          dateFin: null,
          soignant: {
            idSoignant: 'soignant-test',
            nom: null,
            prenom: 'Alex',
            email: 'secret@example.test',
          },
        },
        {
          idConsentement: 'autre-consentement',
          dateDebut: null,
          dateFin: null,
          soignant: { idSoignant: 'soignant-test', nom: null, prenom: 'Alex' },
        },
      ]);

      const result = await service.listMyConsents(PATIENT_ID);

      expect(repository.listForPatient).toHaveBeenCalledWith(PATIENT_ID);
      expect(JSON.parse(JSON.stringify(result))).toEqual({
        items: [
          {
            consentId: CONSENT_ID,
            soignant: {
              soignantId: 'soignant-test',
              nom: null,
              prenom: 'Alex',
            },
            dateDebut: '2026-11-01T10:00:00.000Z',
            dateFin: null,
            etat: 'ACTIF',
          },
          {
            consentId: 'autre-consentement',
            soignant: {
              soignantId: 'soignant-test',
              nom: null,
              prenom: 'Alex',
            },
            dateDebut: null,
            dateFin: null,
            etat: 'INACTIF',
          },
        ],
      });
    });

    it('retourne items vide pour un patient sans consentement', async () => {
      repository.listForPatient.mockResolvedValue([]);
      await expect(service.listMyConsents(PATIENT_ID)).resolves.toEqual({
        items: [],
      });
    });

    it('ne consulte pas la base pour une identité inexploitable', async () => {
      await expect(service.listMyConsents('patient-test')).resolves.toEqual({
        items: [],
      });
      expect(repository.listForPatient).not.toHaveBeenCalled();
    });

    it('propage les erreurs de persistance', async () => {
      const error = new Error('connexion perdue');
      repository.listForPatient.mockRejectedValue(error);
      await expect(service.listMyConsents(PATIENT_ID)).rejects.toBe(error);
    });
  });

  describe('withdrawConsent', () => {
    it.each([null, new Date('2026-12-02T10:00:00Z')])(
      'remplace une fin absente ou future (%s) dans la transaction',
      async (dateFin) => {
        repository.findForPatientForUpdate.mockResolvedValue({
          idConsentement: CONSENT_ID,
          dateFin,
        });
        await expect(
          service.withdrawConsent(PATIENT_ID, CONSENT_ID),
        ).resolves.toBeUndefined();
        expect(transaction).toHaveBeenCalledTimes(1);
        expect(repository.findForPatientForUpdate).toHaveBeenCalledWith(
          manager,
          CONSENT_ID,
          PATIENT_ID,
        );
        expect(repository.recordWithdrawal).toHaveBeenCalledWith(
          manager,
          CONSENT_ID,
          PATIENT_ID,
          NOW,
        );
      },
    );

    it.each([
      ['absente', null],
      ['future', new Date('2026-12-02T10:00:00Z')],
    ])(
      'enregistre le retrait d’un consentement dont le début est %s, la fin ne dépendant pas du début',
      async (_label, dateDebut) => {
        repository.findForPatientForUpdate.mockResolvedValue({
          idConsentement: CONSENT_ID,
          dateDebut,
          dateFin: null,
        });
        await expect(
          service.withdrawConsent(PATIENT_ID, CONSENT_ID),
        ).resolves.toBeUndefined();
        expect(repository.recordWithdrawal).toHaveBeenCalledWith(
          manager,
          CONSENT_ID,
          PATIENT_ID,
          NOW,
        );
      },
    );

    it.each([null, new Date('2026-12-02T10:00:00Z')])(
      'préserve une fin déjà passée même si le début est absent ou futur (%s)',
      async (dateDebut) => {
        repository.findForPatientForUpdate.mockResolvedValue({
          idConsentement: CONSENT_ID,
          dateDebut,
          dateFin: new Date('2026-11-30T10:00:00Z'),
        });
        await service.withdrawConsent(PATIENT_ID, CONSENT_ID);
        expect(repository.recordWithdrawal).not.toHaveBeenCalled();
      },
    );

    it.each([new Date('2026-11-30T10:00:00Z'), NOW])(
      'préserve une fin déjà passée ou atteinte (%s)',
      async (dateFin) => {
        repository.findForPatientForUpdate.mockResolvedValue({
          idConsentement: CONSENT_ID,
          dateFin,
        });
        await expect(
          service.withdrawConsent(PATIENT_ID, CONSENT_ID),
        ).resolves.toBeUndefined();
        expect(repository.recordWithdrawal).not.toHaveBeenCalled();
      },
    );

    it('un retrait répété ne réécrit pas la première date', async () => {
      const row = { idConsentement: CONSENT_ID, dateFin: null as Date | null };
      repository.findForPatientForUpdate.mockResolvedValue(row);
      repository.recordWithdrawal.mockImplementation(
        (_manager, _consentId, _patientId, now: Date) => {
          row.dateFin = now;
        },
      );
      await service.withdrawConsent(PATIENT_ID, CONSENT_ID);
      jest.setSystemTime(new Date('2026-12-02T10:00:00Z'));
      await service.withdrawConsent(PATIENT_ID, CONSENT_ID);
      expect(repository.recordWithdrawal).toHaveBeenCalledTimes(1);
      expect(row.dateFin).toEqual(NOW);
    });

    it('renvoie le même 404 pour un consentement absent ou appartenant à autrui', async () => {
      repository.findForPatientForUpdate.mockResolvedValue(null);
      await expect(
        service.withdrawConsent(PATIENT_ID, CONSENT_ID),
      ).rejects.toThrow(NotFoundException);
      expect(repository.recordWithdrawal).not.toHaveBeenCalled();
    });

    it.each([
      ['patient-test', CONSENT_ID],
      [PATIENT_ID, 'consent-test'],
    ])(
      'refuse les identifiants invalides sans transaction (%s, %s)',
      async (patientId, consentId) => {
        await expect(
          service.withdrawConsent(patientId, consentId),
        ).rejects.toThrow('Consentement introuvable.');
        expect(transaction).not.toHaveBeenCalled();
      },
    );

    it('propage une erreur d’écriture pour laisser la transaction annuler le retrait', async () => {
      repository.findForPatientForUpdate.mockResolvedValue({ dateFin: null });
      const error = new Error('écriture impossible');
      repository.recordWithdrawal.mockRejectedValue(error);
      await expect(
        service.withdrawConsent(PATIENT_ID, CONSENT_ID),
      ).rejects.toBe(error);
    });
  });
});
