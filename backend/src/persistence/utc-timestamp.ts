import { type CustomTypesConfig, types } from 'pg';
import type { ValueTransformer } from 'typeorm';

// Convention du projet : les colonnes TIMESTAMP sans fuseau stockent des instants UTC.

// Écriture : la date part en heure UTC, sans dépendre du fuseau du serveur.
// Lecture : déjà exacte grâce au parseur ci-dessous.
export const utcTimestampTransformer: ValueTransformer = {
  to: (value: Date | null) =>
    value instanceof Date ? value.toISOString().slice(0, -1) : value,
  from: (value: Date | null) => value,
};

// Lecture : par défaut, `pg` lit l'heure stockée comme une heure locale. Une heure supprimée par
// un changement d'heure (02:30 le jour du passage à l'heure d'été à Paris) serait alors décalée.
// Ce parseur lit donc les TIMESTAMP directement comme de l'UTC, quel que soit le fuseau du serveur.
// Il est passé à la connexion (`extra.types`) : les autres types gardent le parseur de `pg`.
export const utcTimestampTypes: CustomTypesConfig = {
  getTypeParser: (oid, format): unknown =>
    oid === types.builtins.TIMESTAMP
      ? (value: string) => new Date(`${value.replace(' ', 'T')}Z`)
      : types.getTypeParser(oid, format),
};
