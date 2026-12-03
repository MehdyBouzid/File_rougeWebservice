import { DataSource, type EntityManager, SelectQueryBuilder } from 'typeorm';
import { MeasurementBatch } from '../../../../../src/features/measurements/entities/measurement-batch.entity';
import { Measurement } from '../../../../../src/features/measurements/entities/measurement.entity';
import { MeasurementsRepository } from '../../../../../src/features/measurements/repositories/measurements.repository';
import { Patient } from '../../../../../src/features/patients/entities/patient.entity';
import { featureEntities } from '../../../../../src/persistence/feature-entities.generated';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

describe('MeasurementsRepository', () => {
  let repository: MeasurementsRepository;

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
    repository = new MeasurementsRepository(source.getRepository(Measurement));
  });

  afterEach(() => jest.restoreAllMocks());

  function spyOnPage() {
    return jest
      .spyOn(SelectQueryBuilder.prototype, 'getManyAndCount')
      .mockResolvedValue([[], 0]);
  }

  it('liste les mesures du patient, les plus récentes d’abord, avec un ordre stable', async () => {
    const execute = spyOnPage();

    await repository.listForPatient(PATIENT_ID, undefined, undefined, 2, 10);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Measurement>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"id_patient" = $1');
    expect(sql).toContain(
      'ORDER BY "Measurement_horodatage" DESC, "Measurement_id_mesure" ASC',
    );
    expect(sql).not.toContain('BETWEEN');
    expect(values).toEqual([PATIENT_ID]);
    expect(query.expressionMap).toMatchObject({ skip: 20, take: 10 });
  });

  it('ne lit que les colonnes exposées par l’API, plus l’identifiant', async () => {
    const execute = spyOnPage();

    await repository.listForPatient(PATIENT_ID, undefined, undefined, 0, 50);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Measurement>;
    const [sql] = query.getQueryAndParameters();
    const selection = sql.slice(0, sql.indexOf(' FROM '));
    expect(selection).toContain('"frequence_cardiaque"');
    expect(selection).toContain('"spo2"');
    expect(selection).toContain('"pas"');
    expect(selection).not.toContain('"id_patient"');
  });

  it('applique la période fournie, bornes incluses', async () => {
    const execute = spyOnPage();
    const start = new Date('2026-11-01T00:00:00Z');
    const end = new Date('2026-11-30T00:00:00Z');

    await repository.listForPatient(PATIENT_ID, start, end, 0, 50);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Measurement>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('BETWEEN $2 AND $3');
    expect(values).toEqual([PATIENT_ID, start, end]);
  });

  it('refuse un lot déjà reçu grâce à la clé primaire, dans le manager transactionnel', async () => {
    const insert = jest.fn().mockResolvedValue({});
    const getRepository = jest.fn().mockReturnValue({ insert });
    const manager = { getRepository } as unknown as EntityManager;

    await repository.registerBatch(manager, 'lot-001', PATIENT_ID);

    expect(getRepository).toHaveBeenCalledWith(MeasurementBatch);
    expect(insert).toHaveBeenCalledWith({
      batchId: 'lot-001',
      idPatient: PATIENT_ID,
    });
  });

  it('vérifie l’existence du patient dans le manager transactionnel', async () => {
    const existsBy = jest.fn().mockResolvedValue(true);
    const manager = { existsBy } as unknown as EntityManager;

    await expect(repository.patientExists(manager, PATIENT_ID)).resolves.toBe(
      true,
    );
    expect(existsBy).toHaveBeenCalledWith(Patient, { idPatient: PATIENT_ID });
  });
});
