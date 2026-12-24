# Veillo — Télésuivi de patients

## 1. Présentation du projet

Veillo est le projet fil rouge du **Mastère 2 Web Services**, **sujet 6 : télésuivi de patients à domicile**. Un service hospitalier souhaite consulter les mesures de ses patients à distance et prévenir les soignants lorsqu’un seuil est dépassé.

Dans ce projet, les montres sont simulées et toutes les données de santé sont fictives. Les parcours ci-dessous décrivent la cible fonctionnelle ; l’avancement figure dans [État actuel et prochaines étapes](#état-actuel-et-prochaines-étapes). Les sections TP présentent le travail réalisé et ses livrables. Pour s’orienter dans le dépôt, voir [Où chercher ?](#où-chercher-).

### Les acteurs

- **Patient :** personne suivie à domicile. Il consulte ses consentements et peut retirer l’autorisation donnée à un soignant.
- **Soignant :** professionnel qui suit des patients, consulte leurs mesures et alertes selon ses droits, configure leurs seuils et marque les alertes prises en charge comme traitées.
- **Montre simulée :** client IoT qui produit des relevés fictifs de fréquence cardiaque, de SpO₂ et de pas, puis les transmet à l’API.

### Des mesures aux alertes

Toutes les minutes, le simulateur envoie un lot pour un patient à `POST /measurements`. Le lot contient `patientId`, un identifiant unique `batchId` et un tableau non vide `measurements`. Chaque relevé comprend un horodatage, une fréquence cardiaque, une SpO₂ et le nombre de pas depuis le relevé précédent.

L’API devra vérifier l’identité et les droits de l’émetteur, puis valider le lot entier. L’enregistrement est atomique : toutes les mesures sont enregistrées ou aucune. Un relevé invalide entraîne le rejet complet ; un `batchId` déjà enregistré donne `409`, même si son contenu est identique.

Les mesures seront comparées aux seuils applicables du patient. Chaque seuil définit un minimum et un maximum pour un type de mesure ; un seul seuil actif est autorisé par patient et par type. Un dépassement crée une alerte `ACTIVE`, liée à la mesure et au seuil concernés.

```mermaid
flowchart LR
    M["Montre simulée"] -->|"Lot toutes les minutes"| API["API : valider et enregistrer"]
    API --> S["Évaluer les seuils du patient"]
    S -->|"Dépassement"| A["Créer une alerte ACTIVE"]
    A --> N["Notifier les soignants concernés"]
```

La notification push prévue contiendra un message générique, sans donnée de santé. Le soignant pourra ensuite consulter l’alerte dans un client externe et la passer de `ACTIVE` à `TRAITEE`. Les destinataires doivent suivre le patient et disposer d’un consentement actif.

Le sujet prévoit également un **webhook signé pour l’intégration IoT**. Son contrat et son articulation avec la notification push restent à définir ; aucun mécanisme de livraison n’est encore implémenté.

Les guides [Mesures](openapi/measurements/measurements-contract.md), [Seuils](openapi/thresholds/thresholds-contract.md) et [Alertes](openapi/alerts/alerts-contract.md) détaillent les JSON et les règles de chaque échange.

### Suivi, consentement et accès aux données

Dans le MCD, `SUIVRE` associe les soignants aux patients qu’ils accompagnent. Un patient peut être suivi par plusieurs soignants et inversement. Le **consentement** représente l’autorisation donnée par un patient à un soignant pour accéder à ses données ; il est distinct du suivi.

Le patient connecté consulte ses consentements avec `GET /patients/me/consents` et retire une autorisation avec `DELETE /patients/me/consents/{consentId}`. Le retrait bloque les accès futurs concernés tout en conservant le consentement, la trace du retrait, les mesures et leur historique.

```mermaid
flowchart TD
    P["Patient connecté"] -->|"Consulte ou retire"| C["Consentement pour un soignant"]
    S["Soignant connecté"] --> V{"Scope, suivi et consentement valides ?"}
    C -->|"Vérifié à chaque accès concerné"| V
    V -->|"Oui"| D["Accès aux données concernées"]
    V -->|"Non"| R["Accès refusé"]
```

Principes d’accès retenus :

- **OAuth 2.0 avec JWT** : des jetons d’accès signés identifient l’appelant et portent ses permissions. Les scopes, distincts pour montre, patient et soignant, indiquent les opérations autorisées ; le backend devra aussi vérifier les droits sur chaque objet.
- Un soignant accède uniquement aux données de ses patients, avec un consentement valide à chaque accès concerné. Les collections restent limitées aux objets accessibles, quels que soient les filtres transmis.
- `401` signale une authentification absente ou invalide ; `403`, un rôle ou scope insuffisant ; `404`, un objet inexistant ou hors du périmètre autorisé.
- Les réponses contiennent uniquement les données nécessaires et les logs ne doivent contenir aucune donnée de santé.

Le [périmètre du contrôle du consentement](docs/design.md#périmètre-du-contrôle-du-consentement) précise les opérations concernées. Les décisions ouvertes sont recensées dans la [conception](docs/design.md#8-décisions-restant-à-clarifier). Le guide [Consentements](openapi/consents/consents-contract.md) précise les opérations du patient.

## 2. Équipe

- **Mehdy** : Conception globale, contrats API et backend Patients, Consentements et Seuils.
- **Ethan** : Backend Mesures, Alertes et Soignants, Docker et conteneurisation.
- **Elamine** : Cache HTTP, tests d’intégration et préparation de Schemathesis.
- **Egor** : IoT et développement du simulateur de montres connectées.

## 3. Architecture et technologies

Le simulateur IoT enverra ses mesures à l’API REST NestJS/TypeScript. L’API utilisera PostgreSQL pour les conserver. Une application mobile externe consommera l’API ; **aucun frontend mobile n’est à développer dans ce projet**. [docs/design.md](docs/design.md) décrit les composants, les échanges, le modèle de données, les contrats à préciser et les décisions de conception.

Le backend utilise NestJS/TypeScript, TypeORM et PostgreSQL. Les [choix techniques](CHOIX_TECHNIQUES.md) expliquent ces technologies ; l’[environnement backend](backend/README.md#environnement-technique) précise les versions, dépendances et outils de test.

### Démarrer avec Docker

Copier [.env.example](.env.example) (variables de connexion et ports à renseigner sur sa machine) vers `.env` si nécessaire et renseigner `DB_PASSWORD`, puis lancer depuis la racine :

```bash
docker compose up -d --build
```

Le backend utilise par défaut `http://localhost:3000` (`GET /` répond actuellement `404`). [Infrastructure Docker](docs/docker.md) : ports, connexion et migrations, commandes Docker, accès PostgreSQL et précautions sur les migrations.

### État actuel et prochaines étapes

**Conception disponible :** MCD, contrats OpenAPI, guides métier et mocks Prism. Certains formats JSON et arbitrages restent ouverts ; un mock ne prouve pas que les règles métier fonctionnent dans le backend.

**Code présent :** un socle NestJS/PostgreSQL et les traitements des six ressources. L’état des routes, des contrôles d’accès et de ce qui reste à raccorder est détaillé dans [Routes et traitements présents](backend/README.md#routes-et-traitements-présents). L’historique SQL de chaque base se vérifie avec le [guide Docker](docs/docker.md#migrations-typeorm).

**À terminer :** OAuth 2.0/JWT selon les [principes de sécurité](docs/design.md#7-sécurité) (choix et modalités à définir), routes V2 (extension facultative du TP6), durcissement (TP9), tests d’intégration, simulateur, notifications push et webhook signé.

Des tests unitaires et HTTP sont présents, sans preuve que tous les parcours fonctionnent avec PostgreSQL ni qu’ils respectent entièrement le contrat. Les [commandes de test](backend/README.md#build-et-tests) indiquent comment lancer les suites et leurs limites.

## 4. Organisation du dépôt

Repères principaux (arborescence abrégée) :

```text
.
├── backend/                   # API NestJS, persistance et tests
├── bruno/                     # Exercices TP1 et requêtes du mock TP3
├── docs/
│   ├── tests/                 # Tests d’intégration et commandes de test
│   ├── images/                # MCD, MLD, MPD (veillo-*.png), diagramme REST et captures
│   ├── design.md              # Architecture, MCD et décisions
│   ├── api.md                 # Opérations et règles API
│   └── api-review.md          # Réponses HTTP et points ouverts
├── openapi/
│   ├── openapi.yaml           # Point d’entrée du contrat
│   ├── measurements/          # Mesures : opérations, composants et guide
│   ├── patients/              # Patients
│   ├── thresholds/            # Seuils
│   ├── alerts/                # Alertes
│   ├── consents/              # Consentements
│   ├── caregivers/            # Guide Soignant, sans endpoint dédié
│   ├── common/                # Définitions partagées
│   ├── auth-jwt/              # Authentification
│   ├── cache/                 # Contrat du cache HTTP des seuils
│   ├── schemathesis/          # Tests contractuels : guide et configuration
│   ├── architecture-api.md    # Navigation et responsabilités
│   ├── bundle.md              # Génération du contrat regroupé
│   ├── spectral.md            # Lint et règles du contrat
│   ├── openapi.bundle.yaml    # Contrat regroupé, généré
│   └── .spectral.yaml         # Règles de validation
├── compose.yaml              # Backend et PostgreSQL
├── compose.migrations.yaml   # Outillage des migrations
├── CHOIX_TECHNIQUES.md
└── IA.md
```

### Où chercher ?

**Par où commencer :** lire ce README, puis le [guide backend](backend/README.md) pour installer et démarrer ; la [conception](docs/design.md) pour le modèle de données et les règles métier ; les [opérations API](docs/api.md) et l’[architecture des contrats](openapi/architecture-api.md) pour les routes et guides OpenAPI ; enfin les [commandes de test](docs/tests/test-commands.md) pour vérifier ses modifications.

Par thème, selon le TP :

- [Conception et guides métier — TP2](#6-tp2--conception-de-lapi-rest) : modèles de données, règles API et contrats de chaque ressource.
- [Contrats et outillage — TP3](#7-tp3--contrat-openapi) : sources YAML, architecture modulaire, validation et mock Prism.
- [Développement et infrastructure — TP4](#8-tp4--implémentation-de-lapi-rest) : couches NestJS, lancement, PostgreSQL et migrations.
- [Tests — TP5](#9-tp5--tests-dintégration-et-schemathesis) : suites existantes et préparation de Schemathesis.
- [Versioning et cache HTTP — TP6](#10-tp6--versioning-cache-http-et-concurrence-optimiste) : contrat des préconditions et espace de développement.

## 5. TP1 — Initialisation et découverte HTTP

Le TP1 a permis d’apprendre à utiliser une API externe et à comprendre les échanges HTTP avec curl et Bruno.

- [Exploration HTTP](docs/http.md) : exercices et notions abordées pour comprendre les échanges HTTP.
- [Collection Bruno](bruno/) : requêtes et assertions sur httpbin et HAPI FHIR pour reproduire les exercices.
- [Utilisation de l’IA](IA.md) : contributions déclarées et limites de l’assistance utilisée dans le projet.

## 6. TP2 — Conception de l'API REST

### Conception et modèles de données

- [Conception du projet](docs/design.md) : architecture, relations métier et décisions ouvertes à consulter avant de développer.
- [MCD — Modèle conceptuel](docs/images/veillo-mcd.png) : entités, associations et cardinalités pour comprendre les liens métier.
- [MLD — Modèle logique](docs/images/veillo-mld.png) : modèle relationnel à consulter pour préparer les relations entre les tables ; il ajoute la table technique `lot_mesure` (idempotence des lots), absente du MCD.
- [MPD — Modèle physique](docs/images/veillo-mpd.png) : structure SQL de référence pour préparer les migrations PostgreSQL.
- [Diagramme REST](docs/design.md#5-modèle-de-ressources-rest) : vue des ressources et de leurs relations HTTP.

### Règles API et guides métier

- [Opérations API](docs/api.md) : routes, méthodes et comportements attendus pour retrouver une opération.
- [Réponses HTTP](docs/api-review.md) : justification des codes de réponse et points encore à valider.
- [Mesures](openapi/measurements/measurements-contract.md) : JSON des lots IoT, consultation, atomicité et doublons ; point d’entrée pour le simulateur.
- [Patients](openapi/patients/patients-contract.md) : réponses JSON pour la liste paginée des patients accessibles et le détail d’un patient.
- [Alertes](openapi/alerts/alerts-contract.md) : liste, détail et traitement d’une alerte, avec les décisions encore ouvertes.
- [Consentements](openapi/consents/consents-contract.md) : le patient consulte ses consentements au format JSON. Un retrait réussi renvoie `204` sans corps de réponse.
- [Seuils](openapi/thresholds/thresholds-contract.md) : JSON de création et de modification, bornes, unicité et préconditions HTTP.
- [Soignants](openapi/caregivers/caregivers-contract.md) : rôle dans le suivi et les accès ; justification de l’absence d’endpoint dédié en V1.

## 7. TP3 — Contrat OpenAPI

- [Architecture des contrats](openapi/architecture-api.md) : organisation des YAML OpenAPI et fichier à modifier.
- [Contrat OpenAPI — fichier parent](openapi/openapi.yaml) : point d’entrée qui relie les opérations et leurs composants ; commencer ici pour parcourir les sources.
- [Bundle OpenAPI](openapi/bundle.md) : générer et mettre à jour le contrat consolidé.
- [Outillage TP3](docs/outillage-tp3.md) : parcours des outils, prérequis et commandes Redocly, Prism et Bruno.
- [Spectral](openapi/spectral.md) : vérifier la conformité du contrat OpenAPI aux règles de lint.
- [Guide du mock Prism](docs/mock-prism.md) : scénarios, résultats observés et limites pour tester sans backend.
- [Requêtes Bruno du mock](bruno/tp3-mock/) : appels HTTP et assertions à exécuter une fois Prism lancé.
- [Environnement Bruno du mock](bruno/environments/mock.bru) : variables à sélectionner pour envoyer les requêtes vers Prism.
- [Documentation HTML Redocly](docs/index.html) : sortie encore vide, à générer avec les commandes du guide d’outillage.

Validation : `openapi.yaml → Redocly (bundle) → openapi.bundle.yaml → Spectral`

Mock : `openapi.yaml → Prism → Bruno`

## 8. TP4 — Implémentation de l'API REST

Le TP4 porte sur l’implémentation du backend NestJS à partir du contrat OpenAPI et des règles métier définies.

- **Conception technique du backend** : [architecture-backend.md](backend/architecture-backend.md) : organisation du backend, responsabilités de chaque couche et conventions de développement.

### Features métier

Les liens mènent au code existant ; l’état des routes est dans [Routes et traitements présents](backend/README.md#routes-et-traitements-présents). Chaque feature suit la même organisation en couches (Controller, Service, Repository, Entities, DTO, Module), décrite dans l’[architecture du backend](backend/architecture-backend.md#modules-et-couches).

- **[Patients](backend/src/features/patients/)** : liste et détail des patients accessibles (suivi et consentement actif), avec pagination.
- **[Consentements](backend/src/features/consents/)** : consultation et retrait par le patient connecté, sans suppression de l’historique.
- **[Seuils](backend/src/features/thresholds/)** : lecture, création et modification des seuils d’un patient, avec contrôle des bornes et écritures transactionnelles.
- **[Soignants](backend/src/features/caregivers/)** : ni Controller ni DTO publics, aucun endpoint propre en V1 ; le Service porte les contrôles d’accès, le verrouillage du consentement et la sélection des destinataires d’alertes ([contrat](openapi/caregivers/caregivers-contract.md)).
- **[Mesures](backend/src/features/measurements/)** : ingestion transactionnelle des lots et consultation des mesures d’un patient.
- **[Alertes](backend/src/features/alerts/)** : détection des dépassements, consultation et passage de `ACTIVE` à `TRAITEE`.

### Outils et lancement

- [Choix techniques](CHOIX_TECHNIQUES.md) : pourquoi NestJS, TypeScript, TypeORM et OpenAPI sont utilisés dans Veillo.
- [Guide backend](backend/README.md) : démarrer le backend, utiliser ses outils et lancer les vérifications.
- [Docker et migrations TypeORM](docs/docker.md) : démarrage, logs, accès PostgreSQL et commandes de migration, avec les précautions sur les données.

Le guide backend détaille aussi les [erreurs HTTP](backend/README.md#erreurs-http), la [validation des réponses](backend/README.md#validation-openapi-des-réponses) et la [pagination](backend/README.md#pagination).

## 9. TP5 — Tests d’intégration et Schemathesis

- [Guide des tests d’intégration](docs/tests/integration-testing.md) : écrire les tests métier, isoler leurs données et lancer la suite d’intégration.
- [Tests contractuels — Schemathesis](openapi/schemathesis/schemathesis.md) : préparation des tests contractuels avec Schemathesis (TP5) ; distingue les essais Prism, le backend et la CI prévue.
- [Tests HTTP du socle](backend/test/e2e/) : suites existantes pour vérifier les échanges HTTP et les mécanismes transversaux.
- [Tests unitaires des ressources](backend/test/unit/features/) : tests isolés des DTO, Controllers et Services, organisés comme le code source.
- [Tests d’intégration](backend/test/integration/) : tests d’assemblage et d’outillage ; les scénarios métier avec persistance et le workflow CI restent à développer (voir le [reste à raccorder](backend/README.md#routes-et-traitements-présents)).
- [**Commandes de test**](docs/tests/test-commands.md) : commandes pour exécuter les différentes suites de tests.

## 10. TP6 — Versioning, cache HTTP et concurrence optimiste

Faire évoluer l’API sans casser les clients existants, optimiser les échanges HTTP et protéger les modifications concurrentes. Le cache HTTP des Seuils (`ETag`, `If-None-Match`, `If-Match`) est implémenté en V1 ; le contrat V2, exigé par le TP, existe ; l’implémentation de ses routes `/v2` est facultative et n’est pas réalisée.

- [ADR 0001 — Versionnement](docs/adr/0001-versioning.md) : exigences du TP6, choix du préfixe d’URI, dépréciation de la V1, migration des clients et état d’implémentation.
- [Contrat V2](openapi/openapi-v2.yaml) et [rapport oasdiff V1/V2](docs/oasdiff-v1-v2.md) : rupture voulue (`If-Match` obligatoire) et rôle d’oasdiff.
- [Contrat du cache HTTP](openapi/cache/cache-contract.md) : ETag, préconditions, réponses `304/412/428`, précautions d’accès et décisions restantes.
- [Composants OpenAPI du cache](openapi/cache/components/) : paramètres, en-têtes, réponses et exemples partagés à consulter pour faire évoluer ce contrat.
- [Opérations Seuils](openapi/thresholds/paths/seuils.yaml) : références du cache dans les opérations HTTP concernées.
- [Contrat des seuils](openapi/thresholds/thresholds-contract.md) : règles métier et protection des modifications concurrentes.
- [Guide du cache](backend/src/common/cache/cache-implementation.md) : implémentation, contrôles d’accès et tests.
- [Gestion des ETag](backend/src/common/cache/etag.util.ts) : génération et comparaison des ETag forts.
- [Commandes de test](docs/tests/test-commands.md) : commandes et prérequis pour exécuter les tests.

## 11. TP8 — Authentification et autorisation

Vérifier l’identité des appelants et limiter leurs accès : l’API valide des jetons JWT signés en RS256 et n’en émet aucun (Resource Server).

**Avancement**

- **Conception validée** : sécurité, identité d’authentification, contrat OpenAPI et guide du contrat.
- **Squelette architectural** : module, classes et entité déclarées dans `backend/src/features/auth-jwt/`, sans logique.
- **Reste à implémenter** : vérification des jetons, résolution de l’identité, Guard et décorateur de scope, configuration, migration `identite_authentification` et enregistrement TypeORM, branchement aux Controllers, tests.

### Conception et contrat

- [Conception de la sécurité](docs/design.md#7-sécurité) : choix OAuth 2.0 et JWT, vérification du jeton, refus `401`/`403`/`404` et matrice des permissions.
- [Identité d’authentification](docs/design.md#identité-dauthentification) : résolution de l’identité métier à partir du claim `sub` par la table technique `identite_authentification`.
- [Règles d’accès communes](docs/api.md#règles-daccès-communes) : scope unique, résolution de l’identité et comportement attendu de l’API.
- [Guide du contrat d’authentification](openapi/auth-jwt/auth-jwt-contract.md) : lecture du contrat de sécurité et de ses contrôles.
- [Schéma de sécurité OpenAPI](openapi/auth-jwt/components/security.yaml) : `bearerAuth`, scopes et claims attendus.
- [Réponses d’erreur partagées](openapi/common/components/responses/responses.yaml) : `401` et `403` avec leurs en-têtes `WWW-Authenticate`.

### Architecture JWT

Module [`backend/src/features/auth-jwt/`](backend/src/features/auth-jwt/) (squelette, logique à écrire) :

- [Module](backend/src/features/auth-jwt/auth-jwt.module.ts) : regroupe et exporte les composants d’authentification.
- [Configuration](backend/src/features/auth-jwt/auth-jwt.config.ts) : émetteur, audience et source des clés de vérification.
- [Vérificateur de jeton](backend/src/features/auth-jwt/services/jwt-verifier.service.ts) : contrôle la signature RS256 et les claims, retourne `sub` et le scope, traduit toute erreur en `401`.
- [Service d’identité](backend/src/features/auth-jwt/services/auth-identity.service.ts) : associe `sub` et scope à l’identité métier, `401` sans association, `403` si le type est incompatible.
- [Repository des identités](backend/src/features/auth-jwt/repositories/auth-identities.repository.ts) : lit une identité par `sub`, sans décision d’accès.
- [Entity `IdentiteAuthentification`](backend/src/features/auth-jwt/entities/identite-authentification.entity.ts) : table technique `sub`, type, patient, soignant.
- [Guard JWT](backend/src/features/auth-jwt/guards/auth-jwt.guard.ts) : extrait le jeton Bearer, orchestre vérification et identité, pose `request.user` et `WWW-Authenticate`.
- [Décorateur de scope](backend/src/features/auth-jwt/guards/required-scope.decorator.ts) : déclare le scope exigé par une route.
- [Types de requête authentifiée](backend/src/features/auth-jwt/guards/authenticated-request.ts) : forme de `request.user` pour un soignant ou un patient.

Suivi détaillé : [backend/README.md](backend/README.md#tp-s8--authentification-et-autorisation).
