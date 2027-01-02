# Veillo — Télésuivi de patients

## 1. Présentation

Veillo est le projet fil rouge du **Mastère 2 Web Services**, **sujet 6 : télésuivi de patients à domicile**. Il permet à un service hospitalier de consulter à distance les mesures de ses patients et de prévenir les soignants lorsqu’un seuil est dépassé.

Les montres sont simulées et toutes les données de santé sont fictives. Le projet couvre l’API et le simulateur ; l’application mobile qui consomme l’API est externe et **aucun frontend n’est à développer**.

| Acteur | Rôle |
| --- | --- |
| Patient | Consulte ses consentements et peut retirer l’autorisation donnée à un soignant. |
| Soignant | Consulte les patients, mesures et alertes autorisés, configure les seuils et traite les alertes. |
| Montre simulée | Produit des relevés fictifs (fréquence cardiaque, SpO₂, pas) et les envoie à l’API. |

### Des mesures aux alertes

```mermaid
flowchart LR
    M["Montre simulée"] -->|"Lot de mesures"| API["API : valider et enregistrer"]
    API --> S["Évaluer les seuils du patient"]
    S -->|"Dépassement"| A["Créer une alerte ACTIVE"]
    A --> N["Envoyer la notification push (conçu)"]
```

- Un lot est enregistré en entier ou rejeté en entier ; un `batchId` déjà reçu donne `409`.
- Un soignant accède aux données d’un patient seulement s’il le suit et dispose d’un consentement actif.

Règles détaillées : [conception](docs/design.md#6-règles-métier), [opérations API](docs/api.md) et [contrat Mesures](openapi/measurements/measurements-contract.md).

### État du projet

| Élément | État |
| --- | --- |
| API V1 | Treize routes métier codées et protégées par JWT. |
| Cache HTTP des seuils | Implémenté (`ETag`, `If-None-Match`, `If-Match`). |
| Contrat V2 | Disponible ; routes `/v2` non implémentées (extension facultative du TP6). |
| Simulateur IoT | Disponible. |
| Notification push | Destinataires sélectionnés et message journalisé ; aucun envoi. |
| Webhook signé (intégration IoT) | Prévu par le sujet ; contrat à définir, non implémenté. |
| Tests d’intégration métier avec base | À écrire. |
| Durcissement (TP9) | À faire. |

L’état détaillé de l’implémentation est tenu dans le [guide backend](backend/README.md#routes-et-traitements-présents).

## 2. Équipe

| Membre | Responsabilités |
| --- | --- |
| Mehdy | Conception globale, contrats API, backend Patients, Consentements et Seuils. |
| Ethan | Backend Mesures, Alertes et Soignants, Docker et conteneurisation. |
| Elamine | Cache HTTP, tests d’intégration, préparation de Schemathesis. |
| Egor | IoT et simulateur de montres connectées. |

## 3. Démarrage

Toutes les commandes partent de la racine du dépôt.

| Prérequis | Usage |
| --- | --- |
| Docker Desktop | Backend, PostgreSQL et migrations. |
| Node.js 22 et npm | Développement hors conteneur, tests, simulateur et outils OpenAPI. |

### Configurer l’environnement

```bash
[ -f .env ] || cp .env.example .env
```

Renseigner `DB_PASSWORD` dans `.env`. Les autres variables sont décrites dans [.env.example](.env.example), y compris `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` et `AUTH_JWT_JWKS_URL`, obligatoires.

### Lancer avec Docker

```bash
docker compose up -d --build
docker compose -f compose.yaml -f compose.migrations.yaml run --rm --build migration-tools npm run migration:run
```

La seconde commande crée les tables : le backend n’applique aucune migration au démarrage. Vérifier que l’API répond :

```bash
curl http://localhost:3000/health/live
```

Compose démarre l’API avec `NODE_ENV=production`. Les routes métier exigent alors un jeton émis par le serveur d’autorisation configuré dans les variables `AUTH_JWT_*` ; avec les valeurs d’exemple, elles répondent `401`.

### Développer avec Docker et des jetons de test

Une commande démarre PostgreSQL, applique les migrations, crée les identités de test, puis lance l’API en `development` et l’émetteur de test :

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --build -d
```

Les trois jetons (`montre`, `patient`, `soignant`), valables une heure, se lisent dans les journaux de l’émetteur :

```bash
docker compose -f compose.yaml -f compose.dev.yaml logs test-issuer
```

- Nouveaux jetons : `docker compose -f compose.yaml -f compose.dev.yaml restart test-issuer`, puis relire les dernières lignes des journaux.
- La commande de démarrage modifie la base locale : migrations en attente et associations `dev-montre`, `dev-patient`, `dev-soignant`. Aucun consentement n’est créé.
- Arrêt sans perte de données : `docker compose -f compose.yaml -f compose.dev.yaml down`, sans l’option `-v`.

L’API ne signe aucun jeton. [compose.dev.yaml](compose.dev.yaml) est réservé au développement.

### Simuler une montre

Avec le jeton `montre` affiché par l’émetteur de test :

```bash
IOT_AUTHORIZATION="Bearer <jeton montre>" npm --prefix backend run iot:simulate -- --once --count 1 --patients 22222222-2222-4222-8222-222222222222
```

Sans `--once`, le simulateur envoie un lot toutes les 60 secondes. Options : [guide backend](backend/README.md#simuler-des-montres-connectées).

### Vérifier les modifications

| Commande | Rôle |
| --- | --- |
| `npm --prefix backend run test:unit` | Tests unitaires. |
| `npm --prefix backend run test:e2e` | Tests HTTP, sans PostgreSQL. |
| `npm --prefix backend run test:infrastructure` | Tests des scripts de migrations et de persistance. |
| `npm --prefix backend run build` | Compilation du backend. |
| `npm --prefix backend run lint` | Lint avec correction automatique des fichiers. |
| `npx @redocly/cli bundle openapi/openapi.yaml -o openapi/openapi.bundle.yaml` | Régénération du contrat regroupé, après modification des sources OpenAPI. |

Détails : [commandes de test](docs/tests/test-commands.md), [Docker et migrations](docs/docker.md), [bundle OpenAPI](openapi/bundle.md).

## 4. Architecture et organisation

Le simulateur et le client mobile externe appellent une API REST **NestJS / TypeScript** en HTTP/JSON. L’API conserve les données dans **PostgreSQL** via **TypeORM**. L’authentification repose sur des jetons JWT signés en RS256, que l’API vérifie sans en émettre.

| Sujet | Document |
| --- | --- |
| Composants, modèle de données, règles et décisions ouvertes | [Conception](docs/design.md) |
| Couches du backend et conventions de développement | [Architecture du backend](backend/architecture-backend.md) |
| Justification des technologies | [Choix techniques](CHOIX_TECHNIQUES.md) |
| Versions et dépendances | [Environnement technique](backend/README.md#environnement-technique) |

### Features métier

Chaque feature est un module NestJS en couches, décrit dans l’[architecture du backend](backend/architecture-backend.md#modules-et-couches).

| Feature | Responsabilité |
| --- | --- |
| [Patients](backend/src/features/patients/) | Liste paginée et détail des patients accessibles. |
| [Consentements](backend/src/features/consents/) | Consultation et retrait par le patient, avec conservation de l’historique. |
| [Seuils](backend/src/features/thresholds/) | Lecture, création et modification des seuils d’un patient. |
| [Soignants](backend/src/features/caregivers/) | Contrôles d’accès et sélection des destinataires d’alertes ; aucune route publique. |
| [Mesures](backend/src/features/measurements/) | Ingestion transactionnelle des lots et consultation des mesures. |
| [Alertes](backend/src/features/alerts/) | Détection des dépassements, consultation et passage de `ACTIVE` à `TRAITEE`. |

Le module transverse [auth-jwt](backend/src/features/auth-jwt/) protège les routes de ces features.

### Organisation du dépôt

```text
.
├── backend/                  # API NestJS, migrations, simulateur et tests
├── bruno/                    # Requêtes HTTP du TP1 et du mock (TP3)
├── docs/                     # Conception, API, sécurité, guides et images
├── openapi/                  # Contrats V1 et V2, organisés par ressource
├── .github/workflows/        # Intégration continue
├── compose.yaml              # Backend et PostgreSQL
├── compose.migrations.yaml   # Outillage des migrations
├── CHOIX_TECHNIQUES.md       # Justification des technologies
└── IA.md                     # Déclaration d’usage de l’IA
```

### Intégration continue

| Workflow | Contrôles |
| --- | --- |
| [ci.yml](.github/workflows/ci.yml) | Bundle et lint Spectral, tests, puis build et essai Schemathesis sans jeton sur l’API démarrée. |
| [oasdiff-v2.yml](.github/workflows/oasdiff-v2.yml) | Ruptures du contrat V2 dans les pull requests vers la branche principale. |
| [schemathesis.yml](.github/workflows/schemathesis.yml) | Emplacement réservé, désactivé. |

Les sections suivantes regroupent les livrables de chaque TP.

## 5. TP1 — Initialisation et découverte HTTP

Découverte des échanges HTTP avec curl et Bruno sur des API externes.

| Livrable | Contenu |
| --- | --- |
| [Exploration HTTP](docs/http.md) | Exercices, notions et reproduction. |
| [Collection Bruno](bruno/) | Requêtes et assertions sur httpbin et HAPI FHIR. |
| [Usage de l’IA](IA.md) | Contributions déclarées et limites de l’assistance. |

## 6. TP2 — Conception de l’API REST

| Livrable | Contenu |
| --- | --- |
| [Conception du projet](docs/design.md) | Architecture, relations métier et décisions ouvertes. |
| [MCD](docs/images/veillo-mcd.png) | Entités, associations et cardinalités. |
| [MLD](docs/images/veillo-mld.png) | Modèle relationnel, dont la table technique `lot_mesure` pour l’idempotence des lots. |
| [MPD](docs/images/veillo-mpd.png) | Structure SQL de référence. |
| [Diagramme REST](docs/design.md#5-modèle-de-ressources-rest) | Ressources et relations HTTP. |
| [Opérations API](docs/api.md) | Routes, méthodes et comportements attendus. |
| [Réponses HTTP](docs/api-review.md) | Justification des codes et points à valider. |

| Guide métier | Contenu |
| --- | --- |
| [Mesures](openapi/measurements/measurements-contract.md) | Lots IoT, consultation, atomicité et doublons. |
| [Patients](openapi/patients/patients-contract.md) | Liste paginée et détail. |
| [Alertes](openapi/alerts/alerts-contract.md) | Liste, détail et traitement. |
| [Consentements](openapi/consents/consents-contract.md) | Consultation et retrait. |
| [Seuils](openapi/thresholds/thresholds-contract.md) | Bornes, unicité et préconditions HTTP. |
| [Soignants](openapi/caregivers/caregivers-contract.md) | Rôle dans les accès ; absence d’endpoint en V1. |

## 7. TP3 — Contrat OpenAPI

| Livrable | Contenu |
| --- | --- |
| [Contrat OpenAPI](openapi/openapi.yaml) | Point d’entrée des sources. |
| [Architecture des contrats](openapi/architecture-api.md) | Organisation des YAML et fichier à modifier. |
| [Outillage TP3](docs/outillage-tp3.md) | Commandes Redocly, Prism et Bruno. |
| [Bundle OpenAPI](openapi/bundle.md) | Génération du contrat regroupé. |
| [Spectral](openapi/spectral.md) | Règles de lint et vérification. |
| [Mock Prism](docs/mock-prism.md) | Scénarios, résultats observés et limites. |
| [Requêtes Bruno du mock](bruno/tp3-mock/) et [environnement](bruno/environments/mock.bru) | Appels et assertions à exécuter sur Prism. |
| [Documentation HTML Redocly](docs/outillage-tp3.md#2-documentation-redocly) | Commande de génération ; la page versionnée est vide. |

## 8. TP4 — Implémentation de l’API REST

| Livrable | Contenu |
| --- | --- |
| [Architecture du backend](backend/architecture-backend.md) | Organisation, responsabilités des couches et conventions. |
| [Guide backend](backend/README.md) | État des routes, lancement et vérifications. |
| [Erreurs HTTP](backend/README.md#erreurs-http) | Format RFC 9457. |
| [Validation des réponses](backend/README.md#validation-openapi-des-réponses) | Contrôle par le contrat et limites. |
| [Pagination](backend/README.md#pagination) | Paramètres, tri et structure des réponses. |
| [Docker et migrations](docs/docker.md) | Commandes, accès PostgreSQL et précautions. |

## 9. TP5 — Tests d’intégration et Schemathesis

| Livrable | Contenu |
| --- | --- |
| [Guide des tests d’intégration](docs/tests/integration-testing.md) | Tests métier à écrire et isolation des données. |
| [Schemathesis](openapi/schemathesis/schemathesis.md) | Tests contractuels sur Prism et sur le backend. |
| [Commandes de test](docs/tests/test-commands.md) | Lancement, ciblage et limites des suites. |
| Tests [unitaires](backend/test/unit/), [d’intégration](backend/test/integration/) et [HTTP](backend/test/e2e/) | Suites du backend. |

## 10. TP6 — Versioning, cache HTTP et concurrence optimiste

| Livrable | Contenu |
| --- | --- |
| [ADR 0001 — Versionnement](docs/adr/0001-versioning.md) | Préfixe d’URI, dépréciation de la V1 et migration des clients. |
| [Contrat V2](openapi/openapi-v2.yaml) | Rupture voulue : `If-Match` obligatoire. |
| [Rapport oasdiff V1/V2](docs/oasdiff-v1-v2.md) | Différences entre les contrats. |
| [Contrat du cache HTTP](openapi/cache/cache-contract.md) | ETag, préconditions et réponses `304`, `412`, `428`. |
| [Composants OpenAPI du cache](openapi/cache/components/) | Paramètres, en-têtes, réponses et exemples partagés. |
| [Opérations Seuils](openapi/thresholds/paths/seuils.yaml) | Application du cache aux routes. |
| [Guide du cache](backend/src/common/cache/cache-implementation.md) | Implémentation, contrôles d’accès et tests. |

## 11. TP8 — Authentification et autorisation

L’API agit comme Resource Server : elle vérifie l’identité des appelants par JWT, puis leurs droits sur les objets demandés.

| Livrable | Contenu |
| --- | --- |
| [Conception de la sécurité](docs/design.md#7-sécurité) | Vérification du jeton, refus `401`/`403`/`404` et matrice des permissions. |
| [Règles d’accès communes](docs/api.md#règles-daccès-communes) | Scope unique et résolution de l’identité. |
| [Guide du contrat d’authentification](openapi/auth-jwt/auth-jwt-contract.md) | Lecture du schéma de sécurité. |
| [Schéma de sécurité OpenAPI](openapi/auth-jwt/components/security.yaml) | `bearerAuth`, scopes et claims. |
| [Architecture du module `auth-jwt`](backend/src/features/auth-jwt/auth-jwt-architecture.md) | Composants et parcours d’une requête. |
| [Modèle de menaces](docs/threat-model.md) | Menaces, contrôles et risques résiduels. |
| [Suivi du TP8](backend/README.md#tp-s8--authentification-et-autorisation) | Implémentation, tests et exigences restantes. |
