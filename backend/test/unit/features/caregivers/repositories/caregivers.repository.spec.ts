import { DataSource, SelectQueryBuilder } from 'typeorm';
import { CaregiversRepository } from '../../../../../src/features/caregivers/repositories/caregivers.repository';
import { Caregiver } from '../../../../../src/features/caregivers/entities/caregiver.entity';
import type { Consent } from '../../../../../src/features/consents/entities/consent.entity';
import { featureEntities } from '../../../../../src/persistence/feature-entities.generated';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

describe('CaregiversRepository — suivi et consentement actif', () => {
  let source: DataSource;
  const repository = new CaregiversRepository();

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
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('exige le suivi et un consentement actif, avec les dates en UTC', async () => {
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getExists')
      .mockResolvedValue(true);

    await expect(
      repository.canAccessPatient(source.manager, PATIENT_ID, CAREGIVER_ID),
    ).resolves.toBe(true);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Caregiver>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).toContain("AT TIME ZONE 'UTC'");
    // Un début vide donne NULL, donc inactif.
    expect(sql).not.toContain('date_debut" IS NULL');
    expect(values).toEqual(expect.arrayContaining([PATIENT_ID, CAREGIVER_ID]));
  });

  it('liste les destinataires à l’instant donné, sans lire d’autre colonne que leur identifiant', async () => {
    const now = new Date('2026-11-20T10:00:00Z');
    const execute = jest
      .spyOn(SelectQueryBuilder.prototype, 'getMany')
      .mockResolvedValue([{ idSoignant: CAREGIVER_ID } as Caregiver]);

    await expect(
      repository.findRecipientIds(source.manager, PATIENT_ID, now),
    ).resolves.toEqual([CAREGIVER_ID]);

    const query = execute.mock.contexts[0] as SelectQueryBuilder<Caregiver>;
    const [sql, values] = query.getQueryAndParameters();
    expect(sql).not.toContain('"email"');
    expect(sql).not.toContain('"specialite"');
    expect(sql).toContain('"suivre"');
    expect(sql).toContain('"consentement"');
    expect(sql).toContain("AT TIME ZONE 'UTC'");
    expect(values).toEqual(
      expect.arrayContaining([PATIENT_ID, now.toISOString()]),
    );
  });

  describe('lockActiveConsent', () => {
    it('verrouille les candidats du couple soignant–patient et vérifie leur validité', async () => {
      const execute = jest
        .spyOn(SelectQueryBuilder.prototype, 'getMany')
        .mockResolvedValue([
          {
            idConsentement: 'consentement-1',
            dateDebut: new Date('2026-11-01T00:00:00Z'),
            dateFin: null,
          },
        ]);

      await expect(
        repository.lockActiveConsent(source.manager, CAREGIVER_ID, PATIENT_ID),
      ).resolves.toBe(true);

      const query = execute.mock.contexts[0] as SelectQueryBuilder<Consent>;
      const [sql, values] = query.getQueryAndParameters();
      expect(sql).toContain('FOR SHARE');
      expect(sql).toContain("AT TIME ZONE 'UTC'");
      expect(sql).toContain('"date_debut"');
      expect(sql).toContain('"date_fin"');
      // Un début vide donne NULL, donc inactif.
      expect(sql).not.toContain('date_debut" IS NULL');
      expect(values).toEqual(
        expect.arrayContaining([PATIENT_ID, CAREGIVER_ID]),
      );
    });

    it('renvoie false lorsqu’aucun consentement actif n’est trouvé', async () => {
      jest.spyOn(SelectQueryBuilder.prototype, 'getMany').mockResolvedValue([]);

      await expect(
        repository.lockActiveConsent(source.manager, CAREGIVER_ID, PATIENT_ID),
      ).resolves.toBe(false);
    });

    it('refuse un consentement devenu inactif pendant l’attente du verrou', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-01T10:00:00Z'));
      jest
        .spyOn(SelectQueryBuilder.prototype, 'getMany')
        .mockImplementation(() => {
          jest.setSystemTime(new Date('2026-12-01T10:00:02Z'));
          return Promise.resolve([
            {
              idConsentement: 'consentement-1',
              dateDebut: new Date('2026-11-01T00:00:00Z'),
              dateFin: new Date('2026-12-01T10:00:01Z'),
            },
          ]);
        });

      await expect(
        repository.lockActiveConsent(source.manager, CAREGIVER_ID, PATIENT_ID),
      ).resolves.toBe(false);
    });

    it('autorise l’accès si un autre consentement reste actif après l’attente', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-01T10:00:00Z'));
      jest
        .spyOn(SelectQueryBuilder.prototype, 'getMany')
        .mockImplementation(() => {
          jest.setSystemTime(new Date('2026-12-01T10:00:02Z'));
          return Promise.resolve([
            {
              idConsentement: 'retire',
              dateDebut: new Date('2026-11-01T00:00:00Z'),
              dateFin: new Date('2026-12-01T10:00:01Z'),
            },
            {
              idConsentement: 'encore-actif',
              dateDebut: new Date('2026-11-01T00:00:00Z'),
              dateFin: null,
            },
          ]);
        });

      await expect(
        repository.lockActiveConsent(source.manager, CAREGIVER_ID, PATIENT_ID),
      ).resolves.toBe(true);
    });
  });
});
