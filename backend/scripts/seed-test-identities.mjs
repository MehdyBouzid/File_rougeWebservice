// Amorçage explicite des données fictives et des identités dev-* attendues par l'émetteur de test.
// Commande manuelle, jamais exécutée par l'API, autorisée seulement si NODE_ENV vaut development ou test.
import pg from 'pg';
import {
  TEST_CAREGIVER_ID,
  TEST_IDENTITIES,
  TEST_PATIENT_ID,
} from './test-identities.mjs';

const ALLOWED_NODE_ENVIRONMENTS = ['development', 'test'];

class TestIdentitiesSeeder {
  /** Reçoit une connexion déjà ouverte vers la base à amorcer. */
  constructor(client) {
    this.client = client;
  }

  /** Crée les données manquantes et réaligne les trois identités, en une seule transaction rejouable. */
  async seed() {
    await this.client.query('BEGIN');
    try {
      await this.insertCareRelationship();
      for (const identity of TEST_IDENTITIES) {
        await this.upsertIdentity(identity);
      }
      await this.client.query('COMMIT');
    } catch (error) {
      await this.client.query('ROLLBACK');
      throw error;
    }
  }

  /** Crée le patient et le soignant fictifs, puis le suivi qui les relie. */
  async insertCareRelationship() {
    await this.client.query(
      'INSERT INTO patient (id_patient, nom, prenom) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [TEST_PATIENT_ID, 'Dev', 'Patient'],
    );
    await this.client.query(
      'INSERT INTO soignant (id_soignant, nom, prenom, email) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
      [TEST_CAREGIVER_ID, 'Dev', 'Soignant', 'dev-soignant@example.test'],
    );
    await this.client.query(
      'INSERT INTO suivre (id_patient, id_soignant) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [TEST_PATIENT_ID, TEST_CAREGIVER_ID],
    );
  }

  /** Associe le sub d'une identité de test à sa cible, en remplaçant une association antérieure. */
  upsertIdentity(identity) {
    return this.client.query(
      'INSERT INTO identite_authentification (sub, type, id_patient, id_soignant) VALUES ($1, $2, $3, $4) ' +
        'ON CONFLICT (sub) DO UPDATE SET type = EXCLUDED.type, id_patient = EXCLUDED.id_patient, id_soignant = EXCLUDED.id_soignant',
      [identity.sub, identity.type, identity.patientId, identity.caregiverId],
    );
  }
}

/** Lit la connexion PostgreSQL dans les mêmes variables que l'API. */
function readConnectionOptions(environment) {
  const requiredVariableNames = [
    'DB_HOST',
    'DB_NAME',
    'DB_USER',
    'DB_PASSWORD',
  ];
  for (const variableName of requiredVariableNames) {
    if (!environment[variableName]) {
      throw new Error(`Variable requise : ${variableName}`);
    }
  }
  let port = 5432;
  if (environment.DB_PORT !== undefined) {
    port = Number(environment.DB_PORT);
  }
  return {
    host: environment.DB_HOST,
    port: port,
    database: environment.DB_NAME,
    user: environment.DB_USER,
    password: environment.DB_PASSWORD,
  };
}

/** Bloque l'amorçage hors des environnements autorisés, car il crée des identités qui donnent accès. */
function assertSeedAllowed(environment) {
  if (ALLOWED_NODE_ENVIRONMENTS.includes(environment.NODE_ENV)) {
    return;
  }
  let receivedValue = environment.NODE_ENV;
  if (receivedValue === undefined) {
    receivedValue = 'absent';
  }
  throw new Error(
    `Amorçage des identités de test refusé : NODE_ENV=${receivedValue}. Définir NODE_ENV=development ou NODE_ENV=test.`,
  );
}

/** Vérifie l'environnement, puis ouvre la connexion, amorce la base et referme. */
async function runSeed(environment) {
  assertSeedAllowed(environment);
  const client = new pg.Client(readConnectionOptions(environment));
  await client.connect();
  try {
    const seeder = new TestIdentitiesSeeder(client);
    await seeder.seed();
  } finally {
    await client.end();
  }
  console.log('Données et identités de test prêtes.');
}

try {
  await runSeed(process.env);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
