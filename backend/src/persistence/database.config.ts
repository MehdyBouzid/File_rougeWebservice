import { join } from 'node:path';
import type { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import { featureEntities } from './feature-entities.generated';
import { utcTimestampTypes } from './utc-timestamp';

/**
 * Construit les options de connexion PostgreSQL à partir des variables d'environnement. Lève une
 * erreur si une variable requise manque ou si `DB_PORT` est invalide.
 */
export function createDatabaseOptions(
  env: NodeJS.ProcessEnv = process.env,
): PostgresConnectionOptions {
  /** Lit une variable d'environnement obligatoire. */
  const required = (key: string): string => {
    const value = env[key];
    if (!value) throw new Error(`Variable requise : ${key}`);
    return value;
  };
  let portText = '5432';
  if (env.DB_PORT !== undefined) {
    portText = env.DB_PORT;
  }
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT doit être un entier entre 1 et 65535.');
  }

  let migrationFilePattern = '*.js';
  if (__filename.endsWith('.ts')) {
    migrationFilePattern = '*.ts';
  }

  return {
    type: 'postgres',
    host: required('DB_HOST'),
    port,
    username: required('DB_USER'),
    password: required('DB_PASSWORD'),
    database: required('DB_NAME'),
    applicationName: 'veillo-backend',
    entities: Object.values(featureEntities).flat(),
    migrations: [join(__dirname, 'migrations', migrationFilePattern)],
    migrationsTableName: 'veillo_migrations',
    migrationsTransactionMode: 'all',
    synchronize: false,
    migrationsRun: false,
    logging: false,
    // Les TIMESTAMP sans fuseau (consentements) sont lus comme de l'UTC.
    extra: { types: utcTimestampTypes },
  };
}
