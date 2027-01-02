# Tests d’intégration — TP5

Dans Veillo, les futurs tests d’intégration métier doivent relier les requêtes HTTP, les Services et PostgreSQL, pour détecter les erreurs que des composants isolés ne révèlent pas.

## Où développer ?

Écrire les tests dans [backend/test/integration/](../../backend/test/integration/), dans des fichiers `*.int-spec.ts` nommés d’après la ressource.

### Tests métier à développer

Six fichiers préparent les scénarios. Ils contiennent uniquement des commentaires et des `it.todo`, sans application de test ni accès à la base.

Deux suites s’exécutent déjà sur PostgreSQL réel : [api-contract.int-spec.ts](../../backend/test/integration/api-contract.int-spec.ts) (statuts et formats) et [security.int-spec.ts](../../backend/test/integration/security.int-spec.ts) (authentification, scopes, BOLA, consentement).

**Patients** — Liste et détail des patients.

- Tests — [patients.int-spec.ts](../../backend/test/integration/patients.int-spec.ts)
- Références — [Patients](../../openapi/patients/patients-contract.md)

**Mesures** — Ingestion des lots et consultation des mesures.

- Tests — [measurements.int-spec.ts](../../backend/test/integration/measurements.int-spec.ts) et [measurement.int-spec.ts](../../backend/test/integration/measurement.int-spec.ts)
- Références — [Mesures](../../openapi/measurements/measurements-contract.md)

**Seuils** — Liste, création, lecture et modification des seuils, avec le cache HTTP.

- Tests — [thresholds.int-spec.ts](../../backend/test/integration/thresholds.int-spec.ts)
- Références — [Seuils](../../openapi/thresholds/thresholds-contract.md) et [cache](../../openapi/cache/cache-contract.md)

**Alertes** — Création après dépassement, consultation et traitement des alertes.

- Tests — [alerts.int-spec.ts](../../backend/test/integration/alerts.int-spec.ts)
- Références — [Alertes](../../openapi/alerts/alerts-contract.md)

**Consentements** — Consultation et retrait des consentements.

- Tests — [consents.int-spec.ts](../../backend/test/integration/consents.int-spec.ts)
- Références — [Consentements](../../openapi/consents/consents-contract.md)

Les treize routes métier sont codées. Toutes exigent un jeton (TP8). Les scénarios `it.todo` restent à écrire.

Le cache HTTP et les ETag des Seuils sont implémentés ; les JSON encore ouverts et le périmètre du consentement restent à finaliser avant de valider les scénarios concernés. L’en-tête de chaque fichier signale des points ouverts à ne pas figer dans les assertions. Les TODO ne constituent pas des tests réussis.

### Autres tests de ce dossier

- [app.module.int-spec.ts](../../backend/test/integration/app.module.int-spec.ts) vérifie l’assemblage NestJS avec un double de connexion, sans PostgreSQL réel.
- [scripts/](../../backend/test/integration/scripts/) teste l’outillage avec des fichiers temporaires, via Node.
- [test-migrations-postgres.mjs](../../backend/test/integration/persistence/test-migrations-postgres.mjs) contrôle les migrations dans une base isolée. Ce script séparé ne teste pas les endpoints métier.

Les [tests unitaires](../../backend/test/unit/) vérifient les composants isolés. Les [tests e2e existants](../../backend/test/e2e/) vérifient les échanges HTTP techniques, sans persistance réelle.

## Quels comportements vérifier ?

Prévoir **au moins un cas nominal et un cas négatif par endpoint implémenté**.

Partir des [règles métier](../design.md#6-règles-métier) et des [contrats par ressource](../../openapi/architecture-api.md#se-repérer), sans inventer les formats encore ouverts.

Les routes Patients, Seuils et Consentements sont codées comme les autres (voir [l’état des routes](../../backend/README.md#routes-et-traitements-présents)).

Exemples de cas à couvrir en premier, pour les routes Mesures et Alertes ; les mêmes principes s’appliquent aux autres ressources :

- **`POST /measurements`** : enregistrement du lot ; rejet d’un lot invalide ou d’un `batchId` déjà reçu. Vérifier l’atomicité et l’absence d’écriture supplémentaire lors d’un rejet.
- **`GET /patients/{patientId}/measurements`** : lecture des données préparées ; paramètres invalides ou patient inaccessible selon les contrôles raccordés.
- **`GET /alerts`** : liste conforme aux données et filtres préparés ; filtre invalide. Vérifier que les filtres n’élargissent jamais les droits.
- **`GET /alerts/{alertId}`** : détail d’une alerte ; identifiant inexistant ou objet inaccessible.
- **`PATCH /alerts/{alertId}`** : passage à `TRAITEE` ; statut invalide ou alerte déjà traitée, selon le contrat et les décisions restant à valider.

Pour chaque cas, vérifier le statut HTTP, le type de contenu, les champs JSON définis et les effets en base.

Pour une erreur, vérifier `application/problem+json`, les propriétés obligatoires de `Problem` et la correspondance entre `status` et le statut HTTP.

Vérifier aussi les headers exigés par l’opération. Le validateur de réponses ne les garantit pas tous ; voir ses [limites](../../backend/README.md#validation-openapi-des-réponses).

Le suivi et le consentement sont contrôlés par les Services ; le Guard JWT contrôle le jeton et le scope (TP8).

Tester ces derniers lorsqu’ils le seront, et ne pas considérer leur absence actuelle comme un succès de sécurité. Signaler les écarts au contrat au lieu d’assouplir les assertions pour obtenir un résultat vert.

## Isoler et réinitialiser les données

**Utiliser une base PostgreSQL réservée aux tests, avec des données fictives.** Le Compose habituel cible la base de développement ; il ne fournit pas encore l’environnement isolé des tests métier.

Le parcours est en place pour les suites avec base :

```text
refuser un DB_NAME sans suffixe _test → appliquer les migrations
→ vider les tables → recréer deux mondes fictifs A et B → exécuter le cas
```

Voir [test-context.ts](../../backend/test/integration/test-context.ts), [test-database.ts](../../backend/test/integration/test-database.ts) et [test-tokens.ts](../../backend/test/integration/test-tokens.ts) (paire RS256 générée au démarrage, clé publique fournie à l’API comme JWKS). Les suites partagent la base : Jest les exécute une par une.

Ne jamais réinitialiser la base de développement ni supprimer ses volumes pour tester. Le mode séquentiel réduit les conflits entre suites, mais ne remplace pas l’isolation.

## Exécuter les tests

Démarrer un PostgreSQL jetable, distinct de la base de développement, puis lancer la suite depuis la racine :

```bash
docker run -d --rm --name veillo-pg-test -e POSTGRES_USER=veillo_test \
  -e POSTGRES_PASSWORD=mot_de_passe_jetable -e POSTGRES_DB=veillo_test \
  -p 127.0.0.1:55499:5432 postgres:17-bookworm
DB_HOST=127.0.0.1 DB_PORT=55499 DB_USER=veillo_test DB_PASSWORD=mot_de_passe_jetable \
  DB_NAME=veillo_test npm --prefix backend run test:integration
docker stop veillo-pg-test
```

La CI fournit la même base dans le job `test`. Voir aussi les [commandes de test](test-commands.md#lancer-les-suites-jest).

## Ce qui reste à implémenter

- Les scénarios métier encore marqués `it.todo`.
- La conservation des résultats en CI.

Le [guide Schemathesis](../../openapi/schemathesis/schemathesis.md) complète ces tests par des requêtes générées depuis OpenAPI.
