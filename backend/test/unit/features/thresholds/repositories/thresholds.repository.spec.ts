import { DataSource, type EntityManager, SelectQueryBuilder } from 'typeorm';
import { Threshold } from '../../../../../src/features/thresholds/entities/threshold.entity';
import { ThresholdsRepository } from '../../../../../src/features/thresholds/repositories/thresholds.repository';
import { featureEntities } from '../../../../../src/persistence/feature-entities.generated';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const SEUIL_ID = '33333333-3333-4333-8333-333333333333';

describe('ThresholdsRepository', () => {
  let source: DataSource;
  let repository: ThresholdsRepository;

  beforeAll(async () => {
    source = new DataSource({
      type: 'postgres',
      entities: Object.values(featureEntities).flat(),
      synchronize: false,
      migrationsRun: false,
    });
    // Métadonnées uniquement : aucune connexion PostgreSQL.
    await (
      source as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    repository = new ThresholdsRepository(source.getRepository(Threshold));
  });

  afterEach(() => jest.restoreAllMocks());

  it('exige le suivi et un consentement actif, avec les dates en UTC', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getExists')
      .mockResolvedValue(false);

    await expect(
      repository.canAccessPatient(source.manager, PATIENT_ID, CAREGIVER_ID),
    ).resolves.toBe(false);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Threshold>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).toContain("AT TIME ZONE 'UTC'");
    expect(values).toEqual(expect.arrayContaining([PATIENT_ID, CAREGIVER_ID]));
  });

  it('liste aussi les seuils inactifs, sans pagination', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getMany')
      .mockResolvedValue([]);

    await repository.listForPatient(PATIENT_ID);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Threshold>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"id_patient" = $1');
    expect(sql).not.toMatch(/WHERE.*"actif"/);
    expect(query.expressionMap.skip).toBeUndefined();
    expect(values).toEqual([PATIENT_ID]);
  });

  it('filtre et verrouille le seuil du patient dans le manager transactionnel', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getOne')
      .mockResolvedValue(null);

    await repository.findForPatientForUpdate(
      source.manager,
      SEUIL_ID,
      PATIENT_ID,
    );

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Threshold>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"id_seuil" = $1');
    expect(sql).toContain('"id_patient" = $2');
    expect(sql).toContain('FOR UPDATE');
    expect(values).toEqual([SEUIL_ID, PATIENT_ID]);
  });

  it('relit la représentation arrondie après l’écriture, dans le même manager', async () => {
    const stored = { idSeuil: SEUIL_ID, valeurMin: 1.01 };
    const store = {
      save: jest.fn().mockResolvedValue({ idSeuil: SEUIL_ID }),
      findOneByOrFail: jest.fn().mockResolvedValue(stored),
    };
    const manager = {
      getRepository: jest.fn().mockReturnValue(store),
    } as unknown as EntityManager;

    await expect(
      repository.save(manager, { idSeuil: SEUIL_ID, valeurMin: 1.005 }),
    ).resolves.toBe(stored);

    expect(store.findOneByOrFail).toHaveBeenCalledWith({ idSeuil: SEUIL_ID });
    expect(store.save.mock.invocationCallOrder[0]).toBeLessThan(
      store.findOneByOrFail.mock.invocationCallOrder[0],
    );
  });
});
