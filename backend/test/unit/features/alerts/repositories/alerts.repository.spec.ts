import {
  DataSource,
  type EntityManager,
  type FindOneOptions,
  SelectQueryBuilder,
} from 'typeorm';
import {
  Alert,
  AlertStatus,
} from '../../../../../src/features/alerts/entities/alert.entity';
import { AlertsRepository } from '../../../../../src/features/alerts/repositories/alerts.repository';
import { featureEntities } from '../../../../../src/persistence/feature-entities.generated';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const ALERT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('AlertsRepository', () => {
  let repository: AlertsRepository;

  beforeAll(async () => {
    const source = new DataSource({
      type: 'postgres',
      entities: Object.values(featureEntities).flat(),
      synchronize: false,
      migrationsRun: false,
    });
    // Métadonnées uniquement : aucune connexion PostgreSQL.
    await (
      source as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    repository = new AlertsRepository(source.getRepository(Alert));
  });

  afterEach(() => jest.restoreAllMocks());

  it('liste les alertes des patients suivis avec consentement actif, avant la pagination', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getManyAndCount')
      .mockResolvedValue([[], 0]);

    await repository.listAccessible(
      CAREGIVER_ID,
      { status: AlertStatus.ACTIVE },
      2,
      10,
    );

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Alert>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).toContain("AT TIME ZONE 'UTC'");
    // Un début vide donne NULL, donc inactif.
    expect(sql).not.toContain('date_debut" IS NULL');
    expect(sql).toContain(
      'ORDER BY "Alert_horodatage" DESC, "Alert_id_alerte" ASC',
    );
    expect(values).toEqual(expect.arrayContaining([CAREGIVER_ID, 'ACTIVE']));
    expect(query.expressionMap).toMatchObject({ skip: 20, take: 10 });
  });

  it('applique le filtre patient et la période seulement lorsqu’ils sont fournis', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getManyAndCount')
      .mockResolvedValue([[], 0]);
    const start = new Date('2026-11-01T00:00:00Z');

    await repository.listAccessible(
      CAREGIVER_ID,
      { patientId: PATIENT_ID, start },
      0,
      50,
    );

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Alert>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"horodatage" >=');
    expect(sql).not.toContain('"statut" =');
    expect(values).toEqual(
      expect.arrayContaining([CAREGIVER_ID, PATIENT_ID, start]),
    );
  });

  it('lit une alerte accessible sans exposer de donnée du soignant', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getOne')
      .mockResolvedValue(null);

    await expect(
      repository.findAccessible(CAREGIVER_ID, ALERT_ID),
    ).resolves.toBeNull();

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Alert>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).not.toContain('"email"');
    expect(sql).not.toContain('FOR UPDATE');
    expect(values).toEqual(expect.arrayContaining([CAREGIVER_ID, ALERT_ID]));
  });

  describe('updateStatusIfActive', () => {
    const managerWith = (affected: number) => {
      const update = jest.fn().mockResolvedValue({ affected });
      const getRepository = jest.fn().mockReturnValue({ update });
      return {
        update,
        getRepository,
        manager: { getRepository } as unknown as EntityManager,
      };
    };

    it('ne modifie que l’alerte visée, dans la transaction, et seulement si elle est encore ACTIVE', async () => {
      const { update, getRepository, manager } = managerWith(1);

      await expect(
        repository.updateStatusIfActive(manager, ALERT_ID, AlertStatus.TRAITEE),
      ).resolves.toBe(true);
      expect(getRepository).toHaveBeenCalledWith(Alert);
      expect(update).toHaveBeenCalledWith(
        { idAlerte: ALERT_ID, statut: AlertStatus.ACTIVE },
        { statut: AlertStatus.TRAITEE },
      );
    });

    it('signale qu’aucune alerte n’a changé si elle était déjà traitée', async () => {
      const { manager } = managerWith(0);

      await expect(
        repository.updateStatusIfActive(manager, ALERT_ID, AlertStatus.TRAITEE),
      ).resolves.toBe(false);
    });
  });

  it('insère les alertes directement dans le manager fourni, sans save()', async () => {
    const insert = jest.fn().mockResolvedValue(undefined);
    const save = jest.fn();
    const getRepository = jest.fn().mockReturnValue({ insert, save });
    const manager = { getRepository } as unknown as EntityManager;
    const alerts = [{ idAlerte: ALERT_ID, statut: AlertStatus.ACTIVE }];

    await repository.insertAll(manager, alerts);

    expect(getRepository).toHaveBeenCalledWith(Alert);
    expect(insert).toHaveBeenCalledWith(alerts);
    expect(save).not.toHaveBeenCalled();
  });

  it('propage l’erreur d’insertion des alertes', async () => {
    const error = new Error('violation');
    const insert = jest.fn().mockRejectedValue(error);
    const manager = {
      getRepository: jest.fn().mockReturnValue({ insert }),
    } as unknown as EntityManager;

    await expect(repository.insertAll(manager, [])).rejects.toBe(error);
  });

  it('n’écrit rien lorsqu’aucun destinataire n’est autorisé', async () => {
    const getRepository = jest.fn();
    const manager = { getRepository } as unknown as EntityManager;

    await repository.addRecipients(manager, []);

    expect(getRepository).not.toHaveBeenCalled();
  });
  it('utilise exclusivement le Repository du manager fourni pour la lecture transactionnelle', async () => {
    const store = {
      findOne: jest
        .fn<Promise<Alert | null>, [FindOneOptions<Alert>]>()
        .mockResolvedValue(null),
    };
    const getRepository = jest.fn().mockReturnValue(store);
    const manager = {
      getRepository,
    } as unknown as EntityManager;
    await expect(
      repository.findAccessible(CAREGIVER_ID, ALERT_ID, manager),
    ).resolves.toBeNull();
    expect(getRepository).toHaveBeenCalledWith(Alert);
    expect(store.findOne.mock.calls[0][0].where).toMatchObject({
      idAlerte: ALERT_ID,
    });
  });
});
