import { DataSource, type EntityManager, SelectQueryBuilder } from 'typeorm';
import { Consent } from '../../../../../src/features/consents/entities/consent.entity';
import { ConsentsRepository } from '../../../../../src/features/consents/repositories/consents.repository';
import { featureEntities } from '../../../../../src/persistence/feature-entities.generated';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const CONSENT_ID = '33333333-3333-4333-8333-333333333333';

describe('ConsentsRepository — consentements du patient connecté', () => {
  let source: DataSource;
  let repository: ConsentsRepository;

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
    repository = new ConsentsRepository(source.getRepository(Consent));
  });

  afterEach(() => jest.restoreAllMocks());

  it('liste les consentements du patient, avec la seule identité du soignant', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getMany')
      .mockResolvedValue([]);

    await repository.listForPatient(PATIENT_ID);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Consent>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"id_soignant"');
    expect(sql).toContain('"nom"');
    expect(sql).not.toContain('"email"');
    expect(sql).not.toContain('"specialite"');
    expect(sql).toContain('"id_patient" = $1');
    expect(values).toEqual([PATIENT_ID]);
  });

  it('verrouille le consentement du patient pour un retrait', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getOne')
      .mockResolvedValue(null);

    await repository.findForPatientForUpdate(
      source.manager,
      CONSENT_ID,
      PATIENT_ID,
    );

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Consent>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"id_consentement" = $1');
    expect(sql).toContain('"id_patient" = $2');
    expect(sql).toContain('FOR UPDATE');
    expect(values).toEqual([CONSENT_ID, PATIENT_ID]);
  });

  it('n’écrit que la date de fin du consentement du patient', async () => {
    const update = jest.fn().mockResolvedValue({});
    const getRepository = jest.fn().mockReturnValue({ update });
    const manager = { getRepository } as unknown as EntityManager;
    const now = new Date('2026-12-01T10:00:00Z');

    await repository.recordWithdrawal(manager, CONSENT_ID, PATIENT_ID, now);

    expect(getRepository).toHaveBeenCalledWith(Consent);
    expect(update).toHaveBeenCalledWith(
      { idConsentement: CONSENT_ID, idPatient: PATIENT_ID },
      { dateFin: now },
    );
  });
});
