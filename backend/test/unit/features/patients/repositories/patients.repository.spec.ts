import { DataSource, SelectQueryBuilder } from 'typeorm';
import { Patient } from '../../../../../src/features/patients/entities/patient.entity';
import { PatientsRepository } from '../../../../../src/features/patients/repositories/patients.repository';
import { featureEntities } from '../../../../../src/persistence/feature-entities.generated';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

describe('PatientsRepository — patients suivis avec consentement actif', () => {
  let repository: PatientsRepository;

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
    repository = new PatientsRepository(source.getRepository(Patient));
  });

  afterEach(() => jest.restoreAllMocks());

  it('filtre par suivi et consentement actif avant la pagination, triée par nom puis prénom', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getManyAndCount')
      .mockResolvedValue([[], 0]);

    await repository.listFollowed(CAREGIVER_ID, 2, 10);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Patient>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).toContain("AT TIME ZONE 'UTC'");
    // Un début vide donne NULL, donc inactif.
    expect(sql).not.toContain('date_debut" IS NULL');
    expect(sql).toMatch(
      /ORDER BY "Patient"\."nom" ASC NULLS LAST, "Patient"\."prenom" ASC NULLS LAST, "Patient"\."id_patient" ASC/,
    );
    expect(values).toContain(CAREGIVER_ID);
    expect(query.expressionMap).toMatchObject({ skip: 20, take: 10 });
  });

  it('recherche le détail dans le même périmètre d’accès', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getOne')
      .mockResolvedValue(null);

    await expect(
      repository.findFollowedById(PATIENT_ID, CAREGIVER_ID),
    ).resolves.toBeNull();

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Patient>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).toContain("AT TIME ZONE 'UTC'");
    expect(values).toEqual(expect.arrayContaining([CAREGIVER_ID, PATIENT_ID]));
  });
});
