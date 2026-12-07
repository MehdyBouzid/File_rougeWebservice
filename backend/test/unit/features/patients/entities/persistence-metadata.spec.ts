import { DataSource } from 'typeorm';
import { Caregiver } from '../../../../../src/features/caregivers/entities/caregiver.entity';
import { Consent } from '../../../../../src/features/consents/entities/consent.entity';
import { Patient } from '../../../../../src/features/patients/entities/patient.entity';
import { PatientFollow } from '../../../../../src/features/patients/entities/patient-follow.entity';
import { Threshold } from '../../../../../src/features/thresholds/entities/threshold.entity';

describe('Mapping Patients, Consentements et Seuils vers le MPD', () => {
  let source: DataSource;

  beforeAll(async () => {
    source = new DataSource({
      type: 'postgres',
      entities: [Patient, PatientFollow, Consent, Threshold, Caregiver],
      synchronize: false,
      migrationsRun: false,
    });
    // Construction des métadonnées uniquement : aucune connexion ni modification SQL.
    await (
      source as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
  });

  it('conserve la clé UUID et les attributs Patients nullables du MPD', () => {
    const metadata = source.getMetadata(Patient);
    expect(
      metadata.primaryColumns.map((column) => column.databaseName),
    ).toEqual(['id_patient']);
    expect(metadata.primaryColumns[0].primaryKeyConstraintName).toBe(
      'pk_patient',
    );
    expect(
      metadata.columns
        .filter((column) => !column.isPrimary)
        .map((column) => [column.databaseName, column.isNullable]),
    ).toEqual([
      ['nom', true],
      ['prenom', true],
      ['date_naissance', true],
    ]);
  });

  it('mappe SUIVRE sans créer une seconde table de jointure', () => {
    expect(
      source.entityMetadatas.filter(
        (metadata) => metadata.tableName === 'suivre',
      ),
    ).toHaveLength(1);
    const metadata = source.getMetadata(PatientFollow);
    expect(
      metadata.primaryColumns.map((column) => column.databaseName),
    ).toEqual(['id_patient', 'id_soignant']);
    expect(metadata.foreignKeys.map((key) => key.name).sort()).toEqual([
      'fk_suivre_patient',
      'fk_suivre_soignant',
    ]);
  });

  it('respecte les relations obligatoires et les dates nullables de Consentement', () => {
    const metadata = source.getMetadata(Consent);
    expect(metadata.foreignKeys.map((key) => key.name).sort()).toEqual([
      'fk_consentement_patient',
      'fk_consentement_soignant',
    ]);
    for (const field of ['dateDebut', 'dateFin']) {
      const column = metadata.findColumnWithPropertyName(field);
      expect(column).toMatchObject({ type: 'timestamp', isNullable: true });
    }
    expect(
      metadata.foreignKeys.every((key) => key.onDelete === 'NO ACTION'),
    ).toBe(true);
  });

  it('conserve les bornes décimales et l’unicité partielle du seuil actif', () => {
    const metadata = source.getMetadata(Threshold);
    expect(metadata.findColumnWithPropertyName('valeurMin')).toMatchObject({
      type: 'numeric',
      precision: 6,
      scale: 2,
    });
    expect(metadata.findColumnWithPropertyName('valeurMax')).toMatchObject({
      type: 'numeric',
      precision: 6,
      scale: 2,
    });
    expect(
      metadata.indices.find(
        (index) => index.name === 'uq_seuil_actif_patient_type',
      ),
    ).toMatchObject({ isUnique: true, where: 'actif' });
    expect(metadata.checks.map((check) => check.name).sort()).toEqual([
      'chk_seuil_bornes',
      'chk_seuil_type_mesure',
    ]);
    expect(metadata.foreignKeys[0].name).toBe('fk_seuil_patient');
  });
});
