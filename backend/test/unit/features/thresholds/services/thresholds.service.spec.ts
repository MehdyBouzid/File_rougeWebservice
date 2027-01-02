import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  type DeepPartial,
  type EntityManager,
  QueryFailedError,
} from 'typeorm';
import { MeasurementType } from '../../../../../src/common/types/measurement-type.enum';
import { createEtag } from '../../../../../src/common/cache/etag.util';
import { Threshold } from '../../../../../src/features/thresholds/entities/threshold.entity';
import { ThresholdDto } from '../../../../../src/features/thresholds/dto/threshold-response.dto';
import type { CaregiversService } from '../../../../../src/features/caregivers/services/caregivers.service';
import type { ThresholdsRepository } from '../../../../../src/features/thresholds/repositories/thresholds.repository';
import { ThresholdsService } from '../../../../../src/features/thresholds/services/thresholds.service';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const SEUIL_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const createDto = {
  typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
  valeurMin: 60,
  valeurMax: 100,
};

describe('ThresholdsService', () => {
  const repository = {
    canAccessPatient: jest.fn(),
    listForPatient: jest.fn(),
    findForPatient: jest.fn(),
    findForPatientForUpdate: jest.fn(),
    save: jest.fn<
      Promise<Threshold>,
      [EntityManager, DeepPartial<Threshold>]
    >(),
  };
  const manager = {} as EntityManager;
  const caregiversService = { lockActiveConsent: jest.fn() };
  const transaction = jest.fn();
  let service: ThresholdsService;
  let threshold: Threshold;
  let storedThreshold: Threshold;

  beforeEach(() => {
    jest.resetAllMocks();
    threshold = Object.assign(new Threshold(), {
      idSeuil: SEUIL_ID,
      idPatient: PATIENT_ID,
      typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
      valeurMin: 60,
      valeurMax: 100,
      actif: true,
    });
    storedThreshold = threshold;
    repository.canAccessPatient.mockResolvedValue(true);
    caregiversService.lockActiveConsent.mockResolvedValue(true);
    repository.listForPatient.mockResolvedValue([threshold]);
    repository.findForPatient.mockImplementation(() =>
      Promise.resolve(storedThreshold),
    );
    repository.findForPatientForUpdate.mockImplementation(() =>
      Promise.resolve(storedThreshold),
    );
    repository.save.mockImplementation((_manager, value) => {
      storedThreshold = Object.assign(new Threshold(), storedThreshold, value);
      return Promise.resolve(storedThreshold);
    });
    transaction.mockImplementation((...args: unknown[]) => {
      const operation = args[args.length - 1] as (
        value: EntityManager,
      ) => Promise<unknown>;
      return operation(manager);
    });
    service = new ThresholdsService(
      repository as unknown as ThresholdsRepository,
      { manager, transaction } as unknown as DataSource,
      caregiversService as unknown as CaregiversService,
    );
  });

  const currentEtag = () => createEtag(new ThresholdDto(storedThreshold));
  const patch = (body: unknown, ifMatch: string | undefined = currentEtag()) =>
    service.updatePatientThreshold(
      CAREGIVER_ID,
      PATIENT_ID,
      SEUIL_ID,
      body,
      ifMatch,
    );

  describe('lectures', () => {
    it('liste les seuils actifs et inactifs dans items, après contrôle d’accès', async () => {
      const inactive = Object.assign({}, threshold, {
        idSeuil: OTHER_ID,
        actif: false,
      });
      repository.listForPatient.mockResolvedValue([threshold, inactive]);
      const result = await service.listPatientThresholds(
        CAREGIVER_ID,
        PATIENT_ID,
      );
      expect(result.items.map((item) => item.actif)).toEqual([true, false]);
      expect(Object.keys(result)).toEqual(['items']);
      expect(repository.canAccessPatient).toHaveBeenCalledWith(
        manager,
        PATIENT_ID,
        CAREGIVER_ID,
      );
      expect(
        repository.canAccessPatient.mock.invocationCallOrder[0],
      ).toBeLessThan(repository.listForPatient.mock.invocationCallOrder[0]);
    });

    it('renvoie items vide pour un patient accessible sans seuil', async () => {
      repository.listForPatient.mockResolvedValue([]);
      await expect(
        service.listPatientThresholds(CAREGIVER_ID, PATIENT_ID),
      ).resolves.toEqual({ items: [] });
    });

    it('projette le détail sans Entity ni relation', async () => {
      const result = await service.getPatientThreshold(
        CAREGIVER_ID,
        PATIENT_ID,
        SEUIL_ID,
      );
      expect(result).not.toBeInstanceOf(Threshold);
      const expectedDetail = Object.assign(
        { seuilId: SEUIL_ID, patientId: PATIENT_ID, actif: true },
        createDto,
      );
      expect(result).toEqual(expectedDetail);
      expect(repository.findForPatient).toHaveBeenCalledWith(
        SEUIL_ID,
        PATIENT_ID,
      );
    });

    it('renvoie 404 pour un seuil absent ou appartenant à un autre patient', async () => {
      repository.findForPatient.mockResolvedValue(null);
      await expect(
        service.getPatientThreshold(CAREGIVER_ID, PATIENT_ID, OTHER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('ne transmet pas un identifiant de seuil invalide à PostgreSQL', async () => {
      await expect(
        service.getPatientThreshold(CAREGIVER_ID, PATIENT_ID, 'seuil-test'),
      ).rejects.toThrow(NotFoundException);
      expect(repository.findForPatient).not.toHaveBeenCalled();
    });

    it('propage une panne de lecture', async () => {
      const error = new Error('connexion perdue');
      repository.listForPatient.mockRejectedValue(error);
      await expect(
        service.listPatientThresholds(CAREGIVER_ID, PATIENT_ID),
      ).rejects.toBe(error);
    });
  });

  describe('accès', () => {
    const operations = [
      () => service.listPatientThresholds(CAREGIVER_ID, PATIENT_ID),
      () => service.getPatientThreshold(CAREGIVER_ID, PATIENT_ID, SEUIL_ID),
      () => service.createPatientThreshold(CAREGIVER_ID, PATIENT_ID, createDto),
      () => patch({ actif: false }),
    ];
    it.each(operations)(
      'refuse sans suivi ou consentement actif, avant lecture ou écriture',
      async (operation) => {
        repository.canAccessPatient.mockResolvedValue(false);
        await expect(operation()).rejects.toThrow('Patient introuvable.');
        expect(repository.listForPatient).not.toHaveBeenCalled();
        expect(repository.findForPatient).not.toHaveBeenCalled();
        expect(repository.findForPatientForUpdate).not.toHaveBeenCalled();
        expect(repository.save).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['soignant-test', PATIENT_ID],
      [CAREGIVER_ID, 'patient-test'],
    ])(
      'refuse un identifiant inexploitable sans requête SQL (%s, %s)',
      async (caregiverId, patientId) => {
        await expect(
          service.listPatientThresholds(caregiverId, patientId),
        ).rejects.toThrow(NotFoundException);
        expect(repository.canAccessPatient).not.toHaveBeenCalled();
      },
    );
  });

  describe('création', () => {
    it('crée un seuil actif, avec UUID serveur et patient du chemin', async () => {
      const result = await service.createPatientThreshold(
        CAREGIVER_ID,
        PATIENT_ID,
        createDto,
      );
      const saved = repository.save.mock.calls[0][1];
      expect(saved.idSeuil).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      const expectedSaved = Object.assign(
        { idPatient: PATIENT_ID, actif: true },
        createDto,
      );
      expect(saved).toMatchObject(expectedSaved);
      expect(repository.save.mock.calls[0][0]).toBe(manager);
      const expectedResponse = Object.assign(
        { patientId: PATIENT_ID, actif: true },
        createDto,
      );
      expect(result).toMatchObject(expectedResponse);
    });

    it('autorise des bornes égales', async () => {
      const equalBounds = Object.assign({}, createDto, { valeurMin: 100 });
      await expect(
        service.createPatientThreshold(CAREGIVER_ID, PATIENT_ID, equalBounds),
      ).resolves.toMatchObject({ valeurMin: 100, valeurMax: 100 });
    });

    it('refuse des bornes inversées sans écriture', async () => {
      const invertedBounds = Object.assign({}, createDto, { valeurMin: 101 });
      await expect(
        service.createPatientThreshold(
          CAREGIVER_ID,
          PATIENT_ID,
          invertedBounds,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('retourne les bornes relues après stockage et non les valeurs initiales', async () => {
      const roundedThreshold = Object.assign(new Threshold(), threshold, {
        valeurMin: 60.01,
      });
      repository.save.mockResolvedValue(roundedThreshold);
      const preciseBounds = Object.assign({}, createDto, { valeurMin: 60.005 });
      await expect(
        service.createPatientThreshold(CAREGIVER_ID, PATIENT_ID, preciseBounds),
      ).resolves.toMatchObject({ valeurMin: 60.01 });
    });
  });

  describe('préconditions', () => {
    // Appels directs : le paramètre par défaut de `patch` remplacerait un If-Match absent.
    const patchWithoutIfMatch = () =>
      service.updatePatientThreshold(
        CAREGIVER_ID,
        PATIENT_ID,
        SEUIL_ID,
        {},
        undefined,
      );

    it('refuse un seuil absent avant les préconditions et le corps', async () => {
      repository.findForPatientForUpdate.mockResolvedValue(null);
      await expect(patchWithoutIfMatch()).rejects.toThrow(NotFoundException);
    });

    it('renvoie 428 avant la validation d’un corps invalide si If-Match est absent', async () => {
      const error = await patchWithoutIfMatch().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(428);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('renvoie 412 pour un ETag périmé avant de valider le corps', async () => {
      const error = await patch({ valeurMin: null }, '"stale"').catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(412);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('utilise une comparaison forte pour If-Match', async () => {
      const error = await patch(
        { valeurMin: null },
        `W/${currentEtag()}`,
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(412);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('renvoie 404 pour un identifiant de seuil non UUID, sans verrou de ligne ni écriture', async () => {
      await expect(
        service.updatePatientThreshold(
          CAREGIVER_ID,
          PATIENT_ID,
          'seuil-test',
          { actif: false },
          '"test"',
        ),
      ).rejects.toThrow(new NotFoundException('Seuil introuvable.'));
      expect(repository.findForPatientForUpdate).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('modification', () => {
    it('contrôle le seuil verrouillé avant d’écrire, dans la même transaction', async () => {
      const ifMatch = currentEtag();
      await expect(patch({ valeurMin: 55 }, ifMatch)).resolves.toMatchObject({
        valeurMin: 55,
        valeurMax: 100,
      });
      expect(transaction).toHaveBeenCalledWith(
        'READ COMMITTED',
        expect.any(Function),
      );
      expect(repository.findForPatientForUpdate).toHaveBeenCalledWith(
        manager,
        SEUIL_ID,
        PATIENT_ID,
      );
      expect(
        repository.findForPatientForUpdate.mock.invocationCallOrder[0],
      ).toBeLessThan(repository.save.mock.invocationCallOrder[0]);
    });

    it('n’écrit que les propriétés envoyées et conserve les autres', async () => {
      await patch({ valeurMax: 120 });
      expect(repository.save).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({
          idSeuil: SEUIL_ID,
          idPatient: PATIENT_ID,
          typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
          valeurMin: 60,
          valeurMax: 120,
          actif: true,
        }),
      );
    });

    it("refuse l'ancien ETag du client B sans écraser la modification du client A", async () => {
      const clientARead = await service.getPatientThreshold(
        CAREGIVER_ID,
        PATIENT_ID,
        SEUIL_ID,
      );
      const clientBRead = await service.getPatientThreshold(
        CAREGIVER_ID,
        PATIENT_ID,
        SEUIL_ID,
      );
      const etagA = createEtag(clientARead);
      const etagB = createEtag(clientBRead);
      expect(etagB).toBe(etagA);

      const updateByA = await patch(
        { valeurMax: clientARead.valeurMax + 1 },
        etagA,
      );
      const etagAfterA = createEtag(updateByA);
      expect(etagAfterA).not.toBe(etagA);

      const staleUpdateByB = await patch(
        { valeurMax: clientBRead.valeurMax + 2 },
        etagB,
      ).catch((error: unknown) => error);
      expect(staleUpdateByB).toBeInstanceOf(HttpException);
      expect((staleUpdateByB as HttpException).getStatus()).toBe(412);
      expect(repository.save).toHaveBeenCalledTimes(1);

      await expect(
        service.getPatientThreshold(CAREGIVER_ID, PATIENT_ID, SEUIL_ID),
      ).resolves.toMatchObject({
        valeurMax: clientARead.valeurMax + 1,
      });
    });

    it('accepte If-Match: * lorsque le seuil existe', async () => {
      await expect(patch({ valeurMax: 101 }, '*')).resolves.toMatchObject({
        valeurMax: 101,
      });
    });

    it.each([
      {},
      null,
      [],
      'invalide',
      { valeurMin: null },
      { actif: null },
      { actif: 'false' },
      { patientId: OTHER_ID },
      { typeMesure: 'PAS' },
    ])(
      'refuse un corps invalide après les préconditions (%j)',
      async (body) => {
        await expect(patch(body)).rejects.toThrow(BadRequestException);
        expect(repository.save).not.toHaveBeenCalled();
      },
    );

    it('valide les bornes après fusion avec la valeur conservée', async () => {
      await expect(patch({ valeurMin: 110 })).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('autorise la désactivation', async () => {
      await expect(patch({ actif: false })).resolves.toMatchObject({
        actif: false,
        valeurMin: 60,
        valeurMax: 100,
      });
    });
  });

  describe('erreurs de persistance', () => {
    const databaseError = (code: string, constraint?: string) =>
      new QueryFailedError(
        'test',
        [],
        Object.assign(new Error('SQL'), { code, constraint }),
      );

    it.each(['create', 'patch'])(
      'traduit le conflit concurrent de l’index en 409 (%s)',
      async (operation) => {
        repository.save.mockRejectedValue(
          databaseError('23505', 'uq_seuil_actif_patient_type'),
        );
        const result =
          operation === 'create'
            ? service.createPatientThreshold(
                CAREGIVER_ID,
                PATIENT_ID,
                createDto,
              )
            : patch({ valeurMax: 110 });
        await expect(result).rejects.toThrow(ConflictException);
      },
    );

    it('traduit une capacité NUMERIC dépassée en 400', async () => {
      repository.save.mockRejectedValue(databaseError('22003'));
      await expect(
        service.createPatientThreshold(CAREGIVER_ID, PATIENT_ID, createDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('traduit une capacité NUMERIC dépassée en 400 lors de la modification', async () => {
      repository.save.mockRejectedValue(databaseError('22003'));
      await expect(patch({ valeurMax: 99999.99 })).rejects.toThrow(
        new BadRequestException(
          'Les bornes dépassent la capacité de stockage du seuil.',
        ),
      );
      expect(repository.save).toHaveBeenCalledTimes(1);
    });

    it('ne transforme pas une autre contrainte unique ou une panne en conflit actif', async () => {
      const error = databaseError('23505', 'pk_seuil');
      repository.save.mockRejectedValue(error);
      await expect(
        service.createPatientThreshold(CAREGIVER_ID, PATIENT_ID, createDto),
      ).rejects.toBe(error);
    });
  });

  describe('consentement verrouillé en écriture', () => {
    const createThreshold = () =>
      service.createPatientThreshold(CAREGIVER_ID, PATIENT_ID, createDto);

    it.each([
      ['création', createThreshold],
      ['modification', () => patch({ actif: false })],
    ])(
      'refuse la %s sans écrire si le consentement a été retiré avant le verrou',
      async (_label, write) => {
        caregiversService.lockActiveConsent.mockResolvedValue(false);

        await expect(write()).rejects.toThrow('Patient introuvable.');
        expect(repository.save).not.toHaveBeenCalled();
        expect(repository.findForPatientForUpdate).not.toHaveBeenCalled();
      },
    );

    it('verrouille le consentement après le contrôle d’accès et avant d’écrire (création)', async () => {
      await createThreshold();

      expect(caregiversService.lockActiveConsent).toHaveBeenCalledWith(
        manager,
        CAREGIVER_ID,
        PATIENT_ID,
      );
      expect(
        repository.canAccessPatient.mock.invocationCallOrder[0],
      ).toBeLessThan(
        caregiversService.lockActiveConsent.mock.invocationCallOrder[0],
      );
      expect(
        caregiversService.lockActiveConsent.mock.invocationCallOrder[0],
      ).toBeLessThan(repository.save.mock.invocationCallOrder[0]);
    });

    it('verrouille le consentement avant le verrou de ligne du seuil (modification)', async () => {
      await patch({ actif: false });

      expect(
        caregiversService.lockActiveConsent.mock.invocationCallOrder[0],
      ).toBeLessThan(
        repository.findForPatientForUpdate.mock.invocationCallOrder[0],
      );
    });

    it('ne verrouille rien pour les lectures', async () => {
      await service.listPatientThresholds(CAREGIVER_ID, PATIENT_ID);
      await service.getPatientThreshold(CAREGIVER_ID, PATIENT_ID, SEUIL_ID);

      expect(caregiversService.lockActiveConsent).not.toHaveBeenCalled();
    });

    it('ne verrouille pas sans accès', async () => {
      repository.canAccessPatient.mockResolvedValue(false);

      await expect(createThreshold()).rejects.toThrow(NotFoundException);
      expect(caregiversService.lockActiveConsent).not.toHaveBeenCalled();
    });
  });
});
