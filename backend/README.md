# Backend Veillo — Infrastructure NestJS

Où développer et comment lancer le backend. Les six ressources sont enregistrées dans `AppModule`.

- **Mehdy :** `patients`, `thresholds` et `consents`.
- **Ethan :** `measurements`, `alerts` et `caregivers`.

L’[architecture du backend](architecture-backend.md) décrit les modules, leurs dépendances et le cheminement HTTP.

Les [choix techniques](../CHOIX_TECHNIQUES.md) justifient les technologies retenues. Les [guides métier](../openapi/architecture-api.md) et les [sources OpenAPI](../openapi/openapi.yaml) définissent les échanges à respecter.

## Routes et traitements présents

Cette section est la référence unique de l’état d’implémentation. Les [six ressources](../README.md#features-métier) sont codées (Entities, Repositories, DTO, Services) ; seul le Service Soignants n’a pas de route.

- **Routes codées :** treize routes métier. Patients (2), Consentements (2), Seuils (4), Mesures (2) et Alertes (3), avec leurs Controllers.
- **Authentification :** les treize routes exigent un JWT et le scope du contrat ([TP S8](#tp-s8--authentification-et-autorisation)).
- **Contrôles d’accès :** l’identité du soignant est transmise au Service. Le suivi et un consentement actif sont exigés pour Patients, Seuils, la consultation des Mesures et les Alertes ; Consentements se limite au périmètre du patient connecté. La règle de consentement est partagée dans [consent-validity.ts](src/features/consents/consent-validity.ts).
- **Cache HTTP des Seuils :** les réponses de détail portent un ETag fort ; `If-None-Match` renvoie `304` après le contrôle d’accès, et le PATCH vérifie `If-Match` sur le seuil verrouillé (`428` absent, `412` non correspondant).
- **Versioning :** seule la V1 est servie ; ses réponses portent les en-têtes `Deprecation`, `Sunset` et `Link`. Le contrat [V2](../openapi/openapi-v2.yaml) n’a aucune route `/v2` implémentée : cette extension est facultative dans le TP6 ([ADR 0001](../docs/adr/0001-versioning.md#état-dimplémentation)).
- **Reste à faire :** durcissement (TP9) et scénarios d’intégration métier encore marqués `it.todo`.

## TP S8 — Authentification et autorisation

L'[architecture interne de `auth-jwt`](src/features/auth-jwt/auth-jwt-architecture.md) décrit les composants, leurs dépendances et le parcours d'une requête authentifiée.

L’API joue le rôle de Resource Server : elle vérifie les jetons et n’en émet aucun. La [conception](../docs/design.md#7-sécurité) détaille le mécanisme, le [contrat](../docs/api.md#règles-daccès-communes) décrit le comportement attendu.

**Conception validée :**

- **Jeton :** JWT signé en RS256, avec le schéma de sécurité `bearerAuth` ([security.yaml](../openapi/auth-jwt/components/security.yaml)).
- **Scope :** claim `scope` égal exactement à `montre`, `patient` ou `soignant`. Absent, vide, multiple ou inconnu, il donne `401` ; `403` est réservé à un jeton bien formé insuffisant pour l’opération ou au type d’identité incompatible.
- **Claims :** `iss`, `aud`, `exp` et `sub` obligatoires, `sub` non vide.
- **Ordre des contrôles :** jeton, association du `sub` en base (`401` sans association), scope et type (`403`), puis objet et consentement (`404`).
- **Route publique :** `GET /health/live` ([HealthController](src/common/health/health.controller.ts)), hors contrat, sans donnée métier.
- **Identité :** le claim `sub` donne l’identité métier par la table technique `identite_authentification` ([conception](../docs/design.md#identité-dauthentification)).
- **Droits :** la [matrice des permissions](../docs/design.md#matrice-rôles--actions) précède les contrôles d’objet et de consentement.

**Implémenté** (code présent dans `src/features/auth-jwt/`) :

- **Dépendance :** `jose` installée dans [package.json](package.json).
- **Module :** [`AuthJwtModule`](src/features/auth-jwt/auth-jwt.module.ts) lit la configuration, choisit la source des clés et exporte le vérificateur et le service d’identité ; chaque module protégé l’importe.
- **Vérificateur :** `JwtVerifierService` ([jwt-verifier.service.ts](src/features/auth-jwt/services/jwt-verifier.service.ts)) utilise `jwtVerify` de `jose`, algorithme `RS256` seul, claims `iss`, `aud`, `exp` et `sub` exigés, `sub` non vide, `scope` strictement `montre`, `patient` ou `soignant`.
- **Identité :** `AuthIdentitiesRepository` et `AuthIdentityService` lisent l’association du `sub` en base à chaque requête, sans cache ; `401` sans association, puis `403` si le type ou le scope est incompatible.
- **Guard et scope :** décorateur `RequiredScope` et `AuthJwtGuard`, qui pose `request.user = { patientId }` pour `PATIENT` et `MONTRE`, `{ caregiverId }` pour `SOIGNANT`, et émet `WWW-Authenticate` : `Bearer` sans jeton, `Bearer error="invalid_token"`, `Bearer error="insufficient_scope"`.
- **Erreurs :** toute exception de la vérification du jeton, JWKS inaccessible compris, donne `401` `application/problem+json` ; une erreur hors vérification (panne PostgreSQL pendant la résolution de l’identité, route protégée sans `@RequiredScope`, identité incohérente en base) donne un `500` générique, sans `WWW-Authenticate` ni détail. L’accès reste refusé dans tous les cas. Le contrat OpenAPI déclare ce `500` (composant `InternalServerError`) sur toutes les opérations protégées de V1 et de V2 ; décision tranchée, voir [conception](../docs/design.md#7-sécurité). Le bundle `openapi.bundle.yaml` doit être régénéré pour le refléter.
- **Persistance :** entité [`AuthIdentity`](src/features/auth-jwt/entities/auth-identity.entity.ts) (table `identite_authentification`), enregistrée dans le registre TypeORM (clé `auth-jwt`), et migration `1794929035075-CreateAuthIdentities` : clé primaire, deux `CHECK`, deux clés étrangères en `NO ACTION`, deux index. Noms des contraintes : [conception](../docs/design.md#modèle-de-lidentité-dauthentification-implémenté).
- **Configuration :** `AuthJwtConfig` ([auth-jwt.config.ts](src/features/auth-jwt/config/auth-jwt.config.ts)) lit et valide `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` et `AUTH_JWT_JWKS_URL`, sans valeur par défaut ; RS256 est imposé par une constante. L’URL du JWKS doit être en HTTPS si `NODE_ENV=production` (HTTP admis en développement et en test) ; l’émetteur et l’audience ne peuvent ni commencer ni finir par un espace. Elle est couverte par des tests unitaires ([auth-jwt.config.spec.ts](test/unit/features/auth-jwt/auth-jwt.config.spec.ts)).

**Testé :**

- **Unitaires :** 485 tests passent (45 suites), dont un qui vérifie le scope posé sur chaque route métier, à partir d’une table tenue à la main d’après le contrat. `auth-jwt` couvre aussi une chaîne HTTP avec `supertest` : sans jeton `401`, jeton malformé, expiré, d’une autre clé ou audience `401`, scope ou type insuffisant `403`, erreurs internes `500`, absence de fuite dans les réponses.
- **E2E :** 193 tests passent ; les refus des routes protégées passent par le vrai Guard.
- **Application démarrée :** vérifiée à la main sur un PostgreSQL jetable (jetons de développement, `200`, `401`, `403`, `404` sans consentement, `500` si la base d’identité est indisponible, démarrage refusé sans configuration).
- **Migration :** vérifiée une fois sur un PostgreSQL jetable (9 migrations montantes et descendantes, `CHECK` et clés étrangères exercés). Aucun test automatisé du dépôt ne la rejoue.
- **HTTP réel (29/12) :** 161 contrôles réussis sur 161, API compilée et PostgreSQL jetable, JWKS local compris.
- **Intégration (29/12) :** 112 tests passent sur PostgreSQL réel (173 `it.todo` restent à écrire), dont [security.int-spec.ts](test/integration/security.int-spec.ts) : `401`, `403`, `404` BOLA en lecture et écriture, consentement. [Commande et base de test](../docs/tests/integration-testing.md#exécuter-les-tests).
- **Non testé :** émetteur JWKS réel ; durées du cache JWKS et rotation de clé ; exécution GitHub Actions.

**Raccordé : oui.**

- **`soignant` :** Patients, Seuils, Alertes et consultation des Mesures. **`patient` :** Consentements.
- **`montre` :** `POST /measurements`. Un `patientId` différent du patient de la montre est refusé en `404`, sans exiger de consentement ([conception](../docs/design.md#identité-dauthentification)).
- **Environnement :** `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` et `AUTH_JWT_JWKS_URL` sont obligatoires ([.env.example](../.env.example)). Pour le développement, [compose.dev.yaml](../compose.dev.yaml) lance un émetteur de test séparé qui affiche un jeton par scope ([commandes](../README.md#développer-avec-docker-et-des-jetons-de-test)) ; l’API n’en signe aucun.

**Filtre d’erreurs :** [problem-details.filter.ts](src/common/http/problem-details.filter.ts) rend les `401` et `403` en `application/problem+json` conforme au schéma `Problem` du contrat, avec `WWW-Authenticate` préservé. Le `type` est `https://veillo.local/errors/http-401` (ou `http-403`) et le titre « Erreur HTTP » ; les exemples du contrat (`about:blank`, « Authentification invalide », « Accès refusé ») sont illustratifs, l’écart est cosmétique. Les `5xx` portent un `detail` générique.

**Reste à réaliser (exigences obligatoires du TP S8) :**

- CI verte : le job Schemathesis envoie un jeton par scope, mais l’opération soignant échoue sur des [écarts entre contrat et validation](../openapi/schemathesis/schemathesis.md#place-dans-la-ci), à arbitrer.
- Partie B (audit BOLA de la cible vulnérable, `rapport-audit.md`) : cible et inventaire du TP S7 non disponibles. Les [contrôles curl sur Veillo](../preuves/veillo-acces.sh) ne la remplacent pas.

Déjà présents : tests d’intégration des refus, [modèle de menaces](../docs/threat-model.md), matrice rôles × actions dans [design.md](../docs/design.md#matrice-rôles--actions), `securitySchemes` `bearerAuth` et réponses `401` et `403` dans `openapi.yaml` et `openapi-v2.yaml`, [déclaration d’usage de l’IA](../IA.md).

## Environnement technique

Technologies présentes, selon [package.json](package.json) :

- **Node.js `22.x` et npm** ([.nvmrc](.nvmrc) indique `22`).
- **NestJS `^11.0.1`**, avec Express, et **TypeScript `^5.7.3`**.
- **Jest `^30.0.0` et Supertest `^7.0.0`** pour les tests.
- **ESLint `^9.18.0` et Prettier `^3.4.2`** pour la qualité du code.
- **TypeORM et le pilote PostgreSQL `pg`**, ainsi que `class-validator` et `class-transformer` pour la validation des DTO.
- Dépendances complémentaires : `reflect-metadata` (`^0.2.2`) et RxJS (`^7.8.1`).

Ces versions sont les contraintes déclarées, pas un relevé des versions installées. [package-lock.json](package-lock.json) verrouille les dépendances utilisées par `npm ci`.

## Prérequis

Toutes les commandes partent de la racine du dépôt.

- **Avec Docker :** Docker Desktop démarré et `.env` renseigné.
- **Hors conteneur :** Node.js 22, npm et PostgreSQL démarré.
- Conserver le `.env` existant ; [.env.example](../.env.example) décrit les variables sans secret réel.

## Démarrer avec Docker

Créer `.env` seulement s’il manque, renseigner `DB_PASSWORD`, puis construire et démarrer les services :

```bash
[ -f .env ] || cp .env.example .env
# Renseigner DB_PASSWORD dans .env avant le premier démarrage.
docker compose up -d --build
```

Le backend utilise le port hôte `BACKEND_PORT`, par défaut `3000`. Aucune route n’est déclarée à la racine : `GET /` répond `404`.

Ports, logs, accès PostgreSQL et migrations : voir le [guide Docker](../docs/docker.md).

## Développer hors conteneur

PostgreSQL reste démarré. Arrêter seulement le backend Docker avant de réutiliser son port, puis installer les dépendances et lancer NestJS :

```bash
docker compose stop backend
npm --prefix backend ci
npm --prefix backend run persistence:sync
(cd backend && node --env-file=../.env node_modules/@nestjs/cli/bin/nest.js start --watch)
```

Le code backend ne lit aucun fichier `.env` : `node --env-file` charge le `.env` racine (Node 22) avant de lancer le CLI Nest. `npm --prefix backend run start:dev` (`nest start --watch`) ne charge pas ce fichier et ne convient que si les variables sont déjà exportées dans le shell. Depuis l’hôte, `DB_HOST` et `DB_PORT` ciblent PostgreSQL via son port publié ; dans Docker, Compose fournit `postgres:5432`. NestJS écoute sur `PORT`, ou `3000` par défaut ; `BACKEND_PORT` ne sert qu’à Compose, pour le port hôte.

## Tester l’API avec Swagger UI

Swagger UI affiche le [bundle OpenAPI](../openapi/openapi.bundle.yaml) sur `http://localhost:3000/docs` (port `BACKEND_PORT`). La page n’existe que si `NODE_ENV` vaut exactement `development`.

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --build -d
docker compose -f compose.yaml -f compose.dev.yaml logs test-issuer
```

1. Copier le jeton du scope voulu, après `TEST TOKEN <scope>:`.
2. Cliquer sur **Authorize**, coller le jeton sans le préfixe `Bearer`, puis valider.
3. Ouvrir une route, cliquer sur **Try it out**, puis sur **Execute**.

Le scope requis figure dans la description de chaque opération. Le jeton reste en mémoire de la page : un rechargement l’efface. Les requêtes partent réellement vers l’API et peuvent écrire en base.

Après une modification du contrat, [régénérer le bundle](../openapi/bundle.md) puis reconstruire l’image. Le bundle ne contient que les routes V1, marquées dépréciées ; les routes `/v2` de [openapi-v2.yaml](../openapi/openapi-v2.yaml) n’y figurent pas.

## Travailler dans une ressource

Dossiers, responsabilités, dépendances entre modules et parcours HTTP : [architecture backend](architecture-backend.md#modules-et-couches). Les étapes pour [ajouter une fonctionnalité](architecture-backend.md#ajouter-une-fonctionnalité) s’y trouvent aussi.

## Validation des entrées

Le [ValidationPipe global](src/validation.pipe.ts) est raccordé dans [main.ts](src/main.ts). Tous les DTO d’entrée (lots de Mesures, filtres de liste de Patients, Mesures et Alertes via [PaginationQueryDto](src/common/http/pagination-query.dto.ts), acquittement d’Alerte, création et modification de Seuil) portent des décorateurs `class-validator` ; une classe TypeScript seule ne suffit pas. Consentements et Soignants n’ont aucun DTO d’entrée.

La configuration rejette les propriétés inconnues (`whitelist` et `forbidNonWhitelisted`), active `transform` et désactive les conversions implicites. Les erreurs passent par le gestionnaire global décrit ci-dessous.

## Validation OpenAPI des réponses

[main.ts](src/main.ts) branche `express-openapi-validator` avec le [bundle](../openapi/openapi.bundle.yaml). L’objectif est de détecter une réponse JSON différente du contrat avant son envoi, sans recopier les contraintes dans un autre schéma.

Le [flux HTTP](architecture-backend.md#cheminement-dune-requête) situe ce contrôle par rapport au Controller et au filtre d’erreurs.

**Configuration active :**

- `validateResponses: true` : contrôler les réponses JSON interceptées et leurs statuts.
- `validateRequests: false` : laisser les entrées au ValidationPipe et aux DTO existants.
- `validateSecurity: false` : laisser la sécurité aux mécanismes NestJS, sans fournir leur implémentation.
- `fileUploader: false` : ne pas activer le traitement des fichiers envoyés.
- `ignoreUndocumented: true` : laisser NestJS gérer les chemins et méthodes absents du contrat.

Les réponses ne sont ni corrigées ni nettoyées automatiquement. Les schémas Mesures sont alignés sur les types entiers, les bornes et le refus des propriétés inconnues des DTO. Le validateur ne complète pas les contraintes des schémas encore ouverts.

**Bundle et Docker :** régénérer puis valider le fichier après une modification des sources selon le [guide du bundle](../openapi/bundle.md#générer-et-mettre-à-jour). Le [Dockerfile](Dockerfile) copie le bundle dans l’image, à `/openapi/openapi.bundle.yaml`, et aucun volume Compose ne le monte. Après une régénération, reconstruire l’image avec `docker compose up -d --build` ; un simple redémarrage garde l’ancien bundle embarqué.

Les [tests HTTP ciblés](test/e2e/openapi-responses.e2e-spec.ts) utilisent le vrai bundle et des Controllers réservés aux tests, sans PostgreSQL. La [commande ciblée](../docs/tests/test-commands.md#cibler-un-fichier) figure dans le guide des commandes de test.

Ils vérifient les réponses conformes ou invalides, les erreurs RFC 9457, les routes non documentées et le passage des réponses `204/304` sans corps. Ils ne prouvent ni les autorisations ni l’ordre métier des contrôles. [Schemathesis](../openapi/schemathesis/schemathesis.md) reste complémentaire pour tester le backend de l’extérieur.

**Limites vérifiées ou relevées dans la bibliothèque :**

- Les headers sortants ne sont pas garantis : le test d’un `201` sans `Location` réussit.
- Le passage des `204/304` sans corps ne prouve pas leur validation complète.
- Les schémas ouverts, comme certaines enveloppes de listes, restent peu contrôlés.
- Le hook JSON natif ignore les réponses `5xx`. Le filtre produit néanmoins un `500` RFC 9457 lorsqu’une autre réponse échoue à la validation.
- Aucun contrôle de suivi, de consentement, de transaction ou d’ordre des erreurs n’est fourni.

**Vérifier :** le fichier [`openapi-responses.e2e-spec.ts`](test/e2e/openapi-responses.e2e-spec.ts) se lance avec la [commande ciblée](../docs/tests/test-commands.md#cibler-un-fichier). Ce module n’accède pas à PostgreSQL et ne prouve pas le fonctionnement métier du backend complet.

**Constat en conteneur (relevé antérieur, non rattaché à un TP) :** l’image Docker du backend a été construite, puis un conteneur temporaire, avec le bundle disponible à `/openapi/openapi.bundle.yaml`, a vérifié le chargement du bundle, un `200` conforme, un JSON invalide bloqué en `500` RFC 9457 et une route absente en `404` RFC 9457. Ce constat ne couvre ni l’accès à PostgreSQL ni les migrations. Il n’a pas été rejoué depuis ; pour le refaire, démarrer le conteneur depuis une image reconstruite avec le bundle à jour et rejouer ces quatre contrôles à la main.

## Erreurs HTTP

[ProblemDetailsFilter](src/common/http/problem-details.filter.ts) est enregistré globalement dans [main.ts](src/main.ts). Il construit les réponses `application/problem+json` prévues pour les erreurs RFC 9457.

**Comportement du code actuel :**

- `type` utilise une URI stable sous `https://veillo.local/errors`, avec les catégories `validation`, `not-found`, `conflict` et `internal-error`. Les autres statuts utilisent `http-<statut>`.
- Les réponses peuvent inclure `detail` et `instance`. Le champ `errors` précise les erreurs de validation `400`.
- Pour les erreurs `500`, le client reçoit un `detail` générique. Le journal serveur ne garde que le type de l’exception et, pour une erreur PostgreSQL, son code, jamais le message ni la stack.

Ce gestionnaire ne fournit pas l’authentification : voir l’[état d’implémentation](#routes-et-traitements-présents).

## Pagination

Les consultations des mesures et des alertes utilisent une pagination **par offset** : le code saute `page × size` lignes, puis lit la page demandée. Cela permet d’accéder directement à une page.

**Paramètres définis dans [OpenAPI](../openapi/common/components/parameters/parameters.yaml) :**

- `page` commence à `0`, avec `0` par défaut ; au-delà de `90071992547409` (`MAX_PAGE`, soit `Number.MAX_SAFE_INTEGER` divisé par `size` maximal, arrondi à l’inférieur), la requête est refusée avec `400`, car le décalage `page × size` ne serait plus un entier exact.
- `size` vaut `50` par défaut ; hors de l’intervalle `1`–`100`, la requête est refusée avec `400`.

Les deux paramètres sont validés par la classe [PaginationQueryDto](src/common/http/pagination-query.dto.ts), que les DTO de requête de chaque liste étendent. Ils doivent être des entiers ; `toStrictQueryInt` retire les espaces autour de la valeur et accepte les zéros initiaux (` 5 `, `007`).

**Structure des réponses :** la [pagination commune](../docs/design.md#pagination-des-collections) fixe `items`, `page`, `size`, `totalItems`, `totalPages` et `links`. Les schémas `PatientPage`, `MeasurementPage` et `AlertPage` la contrôlent dans les [contrats OpenAPI](../openapi/architecture-api.md). Le [générateur de liens](src/common/http/pagination.util.ts) conserve les filtres actifs. Les [DTO Patients](src/features/patients/dto/patient-response.dto.ts), [Mesures](src/features/measurements/dto/measurement-response.dto.ts) et [Alertes](src/features/alerts/dto/alert-response.dto.ts) décrivent ces réponses.

**Tri :** les Repositories Mesures, Alertes et Patients appliquent l’[ordre fixé](../docs/design.md#tri-des-collections-paginées).

**Accès :** les routes paginées reçoivent l’identité du soignant du Guard. Le filtrage d’accès précède le comptage et la pagination.

## Simuler des montres connectées

Le script IoT Node.js envoie des lots conformes à `POST /measurements`. Il utilise les
valeurs par défaut `patient-001`, `patient-002` et `patient-003`, trois montres et un
envoi toutes les 60 secondes.

```bash
npm --prefix backend run iot:simulate -- --once
npm --prefix backend run iot:simulate -- --count 5 --patients patient-001,patient-002
```

Utilisez `API_URL`, `PATIENT_IDS`, `WATCH_COUNT`, `IOT_INTERVAL_MS` ou
`IOT_AUTHORIZATION` pour configurer le simulateur. Pour un envoi continu :

```bash
npm --prefix backend run iot:simulate
```

## Enregistrement des entités

Le [registre généré](src/persistence/feature-entities.generated.ts) alimente `TypeOrmModule.forFeature(...)` dans chaque ressource. Il enregistre neuf Entities : `PatientFollow`, `Patient`, `MeasurementBatch`, `Measurement`, `Threshold`, `AlertRecipient`, `Alert`, `Consent` et `Caregiver`. `PatientFollow` mappe la table de jointure `suivre` et `AlertRecipient` celle des destinataires d’alertes ; aucune des deux n’ajoute de ressource HTTP.

Le [générateur](scripts/sync-feature-entities.mjs) recherche les fichiers `*.entity.ts`, y compris dans les sous-dossiers. Il reconnaît les classes avec export nommé et décorateur `@Entity()` ou `@ViewEntity()`, importé par nom depuis `typeorm` ; les alias d’import sont acceptés.

Après ajout ou renommage d’une Entity pendant le mode watch :

```bash
npm --prefix backend run persistence:sync
npm --prefix backend run persistence:check
```

`sync` écrit le registre si nécessaire ; `check` vérifie sans écrire. Redémarrer ensuite le serveur. Modifier les champs d’une Entity déjà enregistrée ne demande pas de modifier les modules.

Les hooks de `build`, `start`, `start:dev` et `test` synchronisent aussi le registre. Ne pas l’éditer à la main : le script lit les sources sans les exécuter et ne crée aucune table.

Le mécanisme couvre les six ressources et la connexion par défaut. `EntitySchema`, imports namespace, connexions nommées et réexports ne sont pas pris en charge.

## PostgreSQL et migrations

[DatabaseModule](src/persistence/database.module.ts) et le pilote `pg` configurent la connexion. Les tables sont créées par les migrations, indépendamment de l’enregistrement des Entities.

Les sept [migrations](src/persistence/migrations/) présentes contiennent du SQL pour les ressources et leurs associations. Consentements nécessite Patient et Soignant ; `recevoir` nécessite Soignant et Alerte. Vérifier les dépendances et l’historique local avant toute application : la présence du SQL ne prouve pas son exécution sur chaque base.

La configuration partagée conserve `synchronize: false` et `migrationsRun: false`. Le [guide des migrations](../docs/docker.md#migrations-typeorm) explique création, génération, statut et application.

## Build et tests

```bash
npm --prefix backend run build
```

Les tests sont centralisés dans [test/](test/), selon l’[architecture backend](architecture-backend.md#organisation-des-fichiers). Consulter les [commandes de test](../docs/tests/test-commands.md) pour lancer les suites, cibler un fichier et connaître leurs prérequis et leurs limites.

Le [guide d’intégration TP5](../docs/tests/integration-testing.md) explique quoi tester et comment isoler les données. [Schemathesis](../openapi/schemathesis/schemathesis.md) explique la vérification de conformité au contrat OpenAPI. Les workflows CI actifs sont décrits dans [ci.yml](../.github/workflows/ci.yml) ; [schemathesis.yml](../.github/workflows/schemathesis.yml) reste un emplacement désactivé.
