import type { DataSource } from 'typeorm';

// Données fictives d'intégration : deux mondes étanches, A et B.
// Chaque monde a un soignant, un patient suivi et consentant, sa montre, un seuil et une alerte.
export const WORLD_A = {
  caregiverId: 'aaaaaaaa-0000-4000-8000-000000000001',
  patientId: 'aaaaaaaa-0000-4000-8000-000000000002',
  consentId: 'aaaaaaaa-0000-4000-8000-000000000003',
  thresholdId: 'aaaaaaaa-0000-4000-8000-000000000004',
  measurementId: 'aaaaaaaa-0000-4000-8000-000000000005',
  alertId: 'aaaaaaaa-0000-4000-8000-000000000006',
  caregiverSub: 'test-soignant-a',
  patientSub: 'test-patient-a',
  watchSub: 'test-montre-a',
};
export const WORLD_B = {
  caregiverId: 'bbbbbbbb-0000-4000-8000-000000000001',
  patientId: 'bbbbbbbb-0000-4000-8000-000000000002',
  consentId: 'bbbbbbbb-0000-4000-8000-000000000003',
  thresholdId: 'bbbbbbbb-0000-4000-8000-000000000004',
  measurementId: 'bbbbbbbb-0000-4000-8000-000000000005',
  alertId: 'bbbbbbbb-0000-4000-8000-000000000006',
  caregiverSub: 'test-soignant-b',
  patientSub: 'test-patient-b',
  watchSub: 'test-montre-b',
};

/** Refuse toute base qui n'est pas explicitement réservée aux tests : la suite vide les tables. */
export function assertTestDatabase(databaseName: string | undefined): void {
  if (databaseName === undefined || !databaseName.endsWith('_test')) {
    throw new Error(
      'Tests d’intégration : DB_NAME doit désigner une base dédiée, terminée par _test.',
    );
  }
}

/** Applique les migrations du projet, vide les tables métier puis recrée les deux mondes. */
export async function resetTestDatabase(dataSource: DataSource): Promise<void> {
  const current: { name: string }[] = await dataSource.query(
    'SELECT current_database() AS name',
  );
  assertTestDatabase(current[0].name);
  await dataSource.runMigrations();
  await dataSource.query(
    'TRUNCATE identite_authentification, recevoir, alerte, seuil, lot_mesure, mesure, consentement, suivre, soignant, patient',
  );
  await insertWorld(dataSource, 'A', WORLD_A);
  await insertWorld(dataSource, 'B', WORLD_B);
}

/** Insère un monde complet, identités d'authentification comprises. */
async function insertWorld(
  dataSource: DataSource,
  label: string,
  world: typeof WORLD_A,
): Promise<void> {
  await dataSource.query(
    'INSERT INTO patient (id_patient, nom, prenom) VALUES ($1, $2, $3)',
    [world.patientId, `Patient ${label}`, 'Test'],
  );
  await dataSource.query(
    'INSERT INTO soignant (id_soignant, nom, prenom, email) VALUES ($1, $2, $3, $4)',
    [
      world.caregiverId,
      `Soignant ${label}`,
      'Test',
      `soignant-${label.toLowerCase()}@example.test`,
    ],
  );
  await dataSource.query(
    'INSERT INTO suivre (id_patient, id_soignant) VALUES ($1, $2)',
    [world.patientId, world.caregiverId],
  );
  await dataSource.query(
    "INSERT INTO consentement (id_consentement, date_debut, id_patient, id_soignant) VALUES ($1, '2026-01-01', $2, $3)",
    [world.consentId, world.patientId, world.caregiverId],
  );
  await dataSource.query(
    "INSERT INTO seuil (id_seuil, type_mesure, valeur_min, valeur_max, id_patient) VALUES ($1, 'PAS', 0, 100, $2)",
    [world.thresholdId, world.patientId],
  );
  await dataSource.query(
    "INSERT INTO mesure (id_mesure, horodatage, frequence_cardiaque, spo2, pas, id_patient) VALUES ($1, '2026-10-10T10:00:00Z', 70, 98, 150, $2)",
    [world.measurementId, world.patientId],
  );
  await dataSource.query(
    'INSERT INTO alerte (id_alerte, valeur_seuil, id_mesure, id_seuil) VALUES ($1, 100, $2, $3)',
    [world.alertId, world.measurementId, world.thresholdId],
  );
  await dataSource.query(
    "INSERT INTO identite_authentification (sub, type, id_patient, id_soignant) VALUES ($1, 'SOIGNANT', NULL, $2), ($3, 'PATIENT', $4, NULL), ($5, 'MONTRE', $4, NULL)",
    [
      world.caregiverSub,
      world.caregiverId,
      world.patientSub,
      world.patientId,
      world.watchSub,
    ],
  );
}
