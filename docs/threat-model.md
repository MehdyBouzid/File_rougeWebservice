# Threat Model — Veillo (TP S7)

Ce document modélise les flux de données, les frontières de confiance et les menaces applicatives de l’API **Veillo** (sujet 6 : télésuivi hospitalier de patients à domicile), en s’appuyant sur **STRIDE** et l’**OWASP API Security Top 10 (2023)**.

Références projet : [conception et MCD](design.md), [opérations API](api.md), [revue HTTP](api-review.md) et [contrat OpenAPI](../openapi/openapi.yaml).

---

## 1. Diagramme de flux et frontières de confiance

Les flèches `F1` à `F10` représentent les flux qui franchissent une frontière de confiance (protocole et authentification indiqués, y compris ceux prévus en S8). Les flux `I1` et `I2` sont internes à la zone Backend.

```mermaid
flowchart LR
   subgraph Z_CLIENTS["Zone Clients et IoT (non fiable)"]
      MOB_SOI["Application mobile — Soignant"]
      MOB_PAT["Application mobile — Patient"]
      IOT["Simulateur IoT / Montres connectees"]
   end

   subgraph Z_IDP["Zone Identite (externe)"]
      IDP["Serveur d autorisation OAuth 2.0 / JWKS"]
   end

   subgraph Z_BACKEND["Zone Backend Veillo (reseau Docker interne)"]
      API["API REST Veillo (NestJS / TypeScript)"]
      DB[("Base PostgreSQL (patient, soignant, suivre, consentement, mesure, lot_mesure, seuil, alerte, recevoir)")]
      LOGS[("Journaux applicatifs (sans donnee de sante)")]
   end

   subgraph Z_PARTENAIRES["Zone Partenaires et Notifications (externe)"]
      PUSH["Service de notifications Push"]
      WEBHOOK["Abonne Webhook IoT"]
   end

   subgraph Z_OPS["Zone Exploitation (interne restreinte)"]
      ADMIN["Exploitant / Administrateur"]
   end

   MOB_SOI -->|"F1 : HTTPS / OAuth 2.0 Auth Code + PKCE (S8)"| IDP
   MOB_PAT -->|"F2 : HTTPS / OAuth 2.0 Auth Code + PKCE (S8)"| IDP
   IOT -->|"F3 : HTTPS / OAuth 2.0 Client Credentials (S8)"| IDP

   MOB_SOI -->|"F4 : HTTPS JSON / Bearer JWT scope soignant (S8)"| API
   MOB_PAT -->|"F5 : HTTPS JSON / Bearer JWT scope patient (S8)"| API
   IOT -->|"F6 : HTTPS JSON / Bearer JWT scope montre (S8)"| API

   API -->|"F7 : HTTPS / Lecture cles publiques JWKS (S8)"| IDP
   API -->|"F8 : HTTPS / Cle API serveur (push generique sans donnee de sante)"| PUSH
   API -->|"F9 : HTTPS / Webhook signe HMAC-SHA256 (a implementer)"| WEBHOOK

   ADMIN -->|"F10 : Docker exec / TCP interne (DB_USER, DB_PASSWORD)"| DB
   ADMIN -->|"F10 : Docker logs / Acces lecture journaux"| LOGS

   API <-->|"I1 : PostgreSQL TCP interne (DB_USER, DB_PASSWORD)"| DB
   API -->|"I2 : stdout stderr (erreurs et audit sans donnee de sante)"| LOGS
```

### Inventaire des flux franchissant une frontière

| Flux | Source → Destination | Protocole et authentification | Données échangées |
| --- | --- | --- | --- |
| **F1** | App mobile Soignant → Serveur OAuth 2.0 | HTTPS · OAuth 2.0 Auth Code + PKCE *(S8)* | Identifiants soignant → JWT (`scope: soignant`) |
| **F2** | App mobile Patient → Serveur OAuth 2.0 | HTTPS · OAuth 2.0 Auth Code + PKCE *(S8)* | Identifiants patient → JWT (`scope: patient`) |
| **F3** | Simulateur IoT → Serveur OAuth 2.0 | HTTPS · OAuth 2.0 Client Credentials *(S8)* | `client_id` / `client_secret` → JWT (`scope: montre`) |
| **F4** | App mobile Soignant → API Veillo | HTTPS/JSON · Bearer JWT `soignant` *(S8)* | `GET /patients`, `GET /patients/{id}/measurements`, `GET/POST/PATCH /seuils`, `GET/PATCH /alerts` |
| **F5** | App mobile Patient → API Veillo | HTTPS/JSON · Bearer JWT `patient` *(S8)* | `GET /patients/me/consents`, `DELETE /patients/me/consents/{consentId}` |
| **F6** | Simulateur IoT → API Veillo | HTTPS/JSON · Bearer JWT `montre` *(S8)* | `POST /measurements` (lots de relevés FC, SpO₂, pas) |
| **F7** | API Veillo → Serveur OAuth 2.0 | HTTPS · Lecture publique JWKS *(S8)* | Clés publiques de vérification de signature JWT |
| **F8** | API Veillo → Service Push | HTTPS · Clé serveur / compte de service | Message générique sans donnée de santé ni identité patient |
| **F9** | API Veillo → Abonné Webhook IoT | HTTPS · Signature HMAC-SHA256 *(à implémenter)* | Notification d’événement technique/alerte signée |
| **F10** | Exploitant → PostgreSQL / Journaux | Docker local / TCP interne · `DB_USER` / `DB_PASSWORD` | Migrations TypeORM, maintenance et lecture des logs |

---

## 2. Analyse des menaces STRIDE et OWASP API Security Top 10 (2023)

Échelle : **Impact** et **Probabilité** notés de `1` (faible) à `3` (élevé) ; **Priorité** = `Impact × Probabilité` (de `1` à `9`).

| # | Flux ou élément | STRIDE | Scénario d’attaque dans votre sujet | Risque Top 10 2023 | Impact | Probabilité | Priorité | Contre-mesure prévue | Statut |
| --- | --- | --- | --- | --- | :---: | :---: | :---: | --- | --- |
| **M1** | **F4** (`GET /patients/{patientId}/measurements`, `GET /alerts/{alertId}`) | **I** (Information disclosure) | Un soignant authentifié (scope `soignant`) appelle `GET /patients/{patientId}/measurements` ou `GET /alerts/{alertId}` avec l’UUID d’un patient qu’il ne suit pas (`suivre`) ou qui vient de retirer son consentement via `DELETE /patients/me/consents/{consentId}`, afin de lire des données de santé non autorisées. *(Contrainte propre : consentement)* | `API1:2023` (BOLA) | 3 | 3 | **9** | Extraire l’ID soignant du JWT, vérifier systématiquement le suivi (`suivre`) et un consentement valide (`date_fin IS NULL OR date_fin > NOW()`) dans les services, et renvoyer `404` uniforme sans distinguer les causes. | `à traiter` |
| **M2** | **F6** (`POST /measurements`) | **T** (Tampering) | Une montre connectée / un simulateur compromis (scope `montre`) envoie un lot sur `POST /measurements` en remplaçant `patientId` par celui d’un autre patient afin d’injecter de fausses mesures (`frequenceCardiaque`, `spo2`) et déclencher de fausses alertes `ACTIVE`. | `API1:2023` (BOLA) | 3 | 3 | **9** | Vérifier le rattachement montre ↔ patient depuis les claims du JWT (jamais sur la seule base du `patientId` envoyé dans le JSON) ; rejeter en `404` si le patient n’est pas rattaché à l’émetteur. | `à traiter` |
| **M3** | **F4**, **F5**, **F6** (API Veillo) | **E** (Elevation of privilege) | Un patient connecté (scope `patient`) ou un simulateur (scope `montre`) appelle `PATCH /alerts/{alertId}`, `PATCH /patients/{patientId}/seuils/{seuilId}` ou `GET /patients` pour acquitter une alerte critique ou modifier un seuil à la place d’un soignant. | `API5:2023` (BFLA) | 3 | 3 | **9** | Mettre en place un contrôle de scopes OAuth 2.0 strict par endpoint (`montre`, `patient`, `soignant`) via un guard global ; renvoyer `403` si le rôle/scope est insuffisant. | `à traiter` |
| **M4** | **F4**, **F5**, **F6**, **F7** (JWT / JWKS) | **S** (Spoofing) | Un tiers appelle `GET /alerts`, `POST /measurements` ou `DELETE /patients/me/consents/{consentId}` sans jeton, avec un JWT expiré, falsifié (`alg: none`) ou signé par une autre clé afin d’usurper l’identité d’un soignant, d’un patient ou d’une montre. | `API2:2023` (Broken Authentication) | 3 | 2 | **6** | Vérifier sur chaque route protégée la signature asymétrique via JWKS (`F7`) avec algorithme imposé côté serveur (`RS256`/`ES256`, `none` refusé), `exp`, `iss` et `aud` ; traduire toute exception de vérification en `401` (`application/problem+json` + `WWW-Authenticate: Bearer`), jamais en `500`. | `à traiter` |
| **M5** | **F4** (`PATCH /seuils/{seuilId}`, `PATCH /alerts/{alertId}`) | **T** (Tampering) | Un soignant tente d’envoyer des propriétés non autorisées (`patientId`, `typeMesure`, `seuilId`) dans un `PATCH`, ou d’écraser silencieusement la modification récente d’un seuil effectuée par un autre soignant. | `API3:2023` (BOPLA) | 3 | 2 | **6** | Schémas distincts lecture/écriture, `ValidationPipe` global (`whitelist: true`, `forbidNonWhitelisted: true`, `additionalProperties: false`) refusant tout champ réservé (`patientId`, `typeMesure`, `seuilId`, `statut`), et `If-Match` (ETag fort, `428`/`412`) + `SELECT ... FOR UPDATE` sur `PATCH /seuils`. | **traité (S9)** |
| **M6** | **F6** (`POST /measurements`), **F4** (`GET /measurements`, `GET /alerts`) | **D** (Denial of service) | Un simulateur défaillant ou malveillant envoie des lots massifs sur `POST /measurements` (des milliers de relevés par requête ou requêtes en rafale), ou un soignant appelle `GET /patients/{patientId}/measurements?size=100000` pour saturer l’API et PostgreSQL. | `API4:2023` (Unrestricted Resource Consumption) | 2 | 3 | **6** | Appliquer un rate limiting global par utilisateur authentifié (`sub`) et par IP sur les routes publiques renvoyant `429 Too Many Requests` avec en-tête `Retry-After`, plafonner la pagination (`size <= 100`, `400` au-delà) et borner la taille des lots (`ArrayMaxSize`). | **traité (S9)** |
| **M7** | **F8** (Push), **I2** (Journaux) & réponses d’erreur | **I** (Information disclosure) | Une notification push transitant par le service tiers (`F8`), une erreur `500` ou une ligne de log (`I2`) divulgue le nom d’un patient, sa fréquence cardiaque ou sa SpO₂ à un tiers non autorisé ou sur l’écran verrouillé du mobile. *(Contrainte propre : données de santé)* | `API8:2023` (Security Misconfiguration) | 3 | 2 | **6** | Limiter `F8` au message générique sans donnée de santé, conserver `ProblemDetailsFilter` (aucune trace d’exception ni détail SQL dans les réponses `500`), ajouter les en-têtes de sécurité (`X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, CORS restreint) et exclure toute donnée médicale des logs. | **traité (S9)** |
| **M8** | **F4** (`PATCH /alerts/{alertId}`), **F5** (`DELETE /patients/me/consents/{consentId}`) | **R** (Repudiation) | Un soignant nie avoir acquitté une alerte critique (`ACTIVE → TRAITEE`) ou un patient conteste la date de retrait de son consentement, sans trace d’audit fiable reliant l’action à l’identité de l’appelant. | `hors Top 10` | 2 | 2 | **4** | Journaliser tous les refus `401`, `403` et `429` ainsi que les actions sensibles (`PATCH /alerts`, `DELETE /consents`) avec l’utilisateur (`sub`), la route et l’identifiant de requête (`requestId`), sans jeton ni donnée personnelle de santé. | **traité (S9)** |
| **M9** | **F4** (`GET /alerts?patientId=...`, `GET /patients/{patientId}`) | **I** (Information disclosure) | Un soignant tente d’énumérer les UUID de patients suivis par d’autres services en testant `GET /alerts?patientId=<uuid>` ou en comparant les réponses d’erreur entre un patient inexistant et un patient non suivi. | `API1:2023` (BOLA) | 2 | 2 | **4** | Renvoyer `200` avec une liste vide pour tout filtre `patientId` hors périmètre sur `GET /alerts`, et un `404` strictement identique en accès direct (`AlertNotFound` / `PatientNotFound`). | `à traiter` |
| **M10** | **F6** (`POST /measurements`) | **T** (Tampering) | Une montre rejoue un lot déjà transmis (`batchId` identique) ou soumet un lot contenant un relevé malformé dans le but d’enregistrer partiellement des mesures incohérentes ou de dupliquer des alertes. *(Contrainte propre : lots atomiques)* | `API6:2023` (Unrestricted Access to Sensitive Business Flows) | 2 | 2 | **4** | Maintenir la validation atomique du lot entier (`400` si un relevé est invalide), la transaction SQL tout-ou-rien et la contrainte de clé primaire `lot_mesure(batch_id)` renvoyant `409 Conflict` sur tout doublon. | `à traiter` |
| **M11** | **F9** (Webhook IoT) | **S** (Spoofing) | Un tiers forge ou rejoue une requête HTTP vers le récepteur partenaire webhook, ou tente de détourner l’URL de destination du webhook vers un service interne (SSRF). *(Contrainte propre : webhook signé)* | `API10:2023` (Unsafe Consumption of APIs) | 2 | 2 | **4** | Signer les requêtes sortantes avec HMAC-SHA256 + horodatage anti-rejeu, exiger HTTPS et restreindre les destinations à une liste blanche configurée côté serveur (jamais fournie par un client). | `à traiter` |
| **M12** | **F10** (Exploitant → PostgreSQL / Logs) | **E** (Elevation of privilege) | Un utilisateur ayant accès à la machine hôte Docker se connecte directement à PostgreSQL via le port publié ou lit `.env`, contournant l’API et ses règles de consentement. | `API8:2023` (Security Misconfiguration) | 2 | 1 | **2** | Garder le port PostgreSQL lié à `127.0.0.1` en local (aucun port DB exposé en production), `.env` hors Git et comptes dédiés à privilèges minimaux. | `accepté` (environnement local de développement avec données fictives ; durcissement système hors périmètre applicatif S8/S9) |

### Synthèse de couverture STRIDE et OWASP API Top 10 (2023)

- **Nombre total de menaces :** `12` (minimum attendu : 10).
- **6 lettres STRIDE couvertes :** **S** (`M4`, `M11`), **T** (`M2`, `M5`, `M10`), **R** (`M8`), **I** (`M1`, `M7`, `M9`), **D** (`M6`), **E** (`M3`, `M12`).
- **Catégories OWASP API Top 10 (2023) couvertes (8 distinctes + hors Top 10) :** `API1:2023`, `API2:2023`, `API3:2023`, `API4:2023`, `API5:2023`, `API6:2023`, `API8:2023`, `API10:2023`, et `hors Top 10` (`M8`).
- **Contraintes propres au sujet 6 couvertes :** contrôle du consentement et effet immédiat du retrait (`M1`, `M8`), absence de donnée de santé dans les push et les logs (`M7`), atomicité et anti-rejeu `batchId` des lots IoT (`M6`, `M10`), webhook signé (`M11`).

---

## 3. Feuille de route des correctifs et tests (TP S8 et TP S9)

### 3.1. Socle d’authentification et de contrôle d’accès traité en S8 (`feat(s08)`)

Les menaces liées à l'authentification et aux autorisations (**M1**, **M2**, **M3** et **M4**) constituent le livrable du **TP S8** (`feat(s08): authentification JWT, contrôle d'accès objet et fonction`) et passent au statut `traité (S8)` à l’issue de S8 :

| Menace | Mesure corrective | Preuve / Test associé | Statut |
| --- | --- | --- | --- |
| **M4 : Vérification stricte des jetons JWT** (`S` · `API2:2023` · Priorité 6) | Validation de la signature via JWKS avec algorithme imposé côté serveur (`RS256`/`ES256`, rejet de `alg: none`), vérification de `exp`, `iss` et `aud`, et traduction systématique de toute erreur de jeton en `401` (`application/problem+json`), jamais en `500`. | Tests négatifs `401` (sans jeton, jeton malformé, `alg: none`, autre clé, expiré, autre audience). | `à traiter` |
| **M3 : Contrôle d’accès au niveau fonction / scopes** (`E` · `API5:2023` BFLA · Priorité 9) | Application de la matrice rôles × actions avec vérification stricte des scopes OAuth 2.0 (`montre`, `patient`, `soignant`) et rejet en `403` lorsque le scope est insuffisant (ex. jeton `patient` ou `montre` appelant `PATCH /alerts/{alertId}` ou `PATCH /patients/{patientId}/seuils/{seuilId}`). | Tests d’intégration `403` (identité valide sans le rôle ou le scope requis). | `à traiter` |
| **M1 & M2 : Contrôle d’accès au niveau objet et consentement** (`I`/`T` · `API1:2023` BOLA lecture & écriture · Priorité 9) | Extraction de l'identité exclusivement depuis le claim `sub` du JWT, vérification du suivi (`suivre`) et du consentement actif (`date_fin IS NULL OR date_fin > NOW()`) pour les soignants (**M1**), vérification du rattachement montre ↔ patient sur `POST /measurements` (**M2**), filtrage des listes (**M9**) et retour `404` uniforme sur tout objet non rattaché. | Tests d’intégration `404` (objet d'un autre utilisateur en lecture/écriture, patient non suivi ou consentement retiré). | `à traiter` |

### 3.2. Plan de traitement et suivi des 3 menaces prioritaires (TP S9)

Les trois menaces prioritaires retenues pour le durcissement de l'API sont **M6**, **M5** et **M7** (couplée à **M8**).

| Menace | Mesure corrective | Preuve / Test associé | Statut |
| --- | --- | --- | --- |
| **M6 : Rate Limiting** (`API4:2023`) | Mise en place d'un limiteur de débit global (`@nestjs/throttler`) indexé par identifiant utilisateur authentifié (ou IP pour les routes publiques), renvoyant `HTTP 429` au format `application/problem+json` avec l'en-tête `Retry-After`. | `backend/test/e2e/rate-limit.e2e-spec.ts` ($N + 1$ requêtes -> `429` + `Retry-After`). | **traité (S9)** |
| **M5 : Mass Assignment** (`API3:2023`) | Typage strict de tous les corps d'écriture avec des DTOs dédiés (`PatchThresholdDto` sur `PATCH /patients/:patientId/seuils/:seuilId`), couplé au `ValidationPipe` global (`whitelist: true`, `forbidNonWhitelisted: true`) et `additionalProperties: false` dans OpenAPI. | `backend/test/e2e/validation.e2e-spec.ts` (rejet `400` sur champ réservé/inconnu). | **traité (S9)** |
| **M7 & M8 : Configuration HTTP & Logs de sécurité** (`API8:2023`) | Ajout de `helmet` (`X-Content-Type-Options: nosniff`, `Strict-Transport-Security`), restriction CORS par liste blanche (`CORS_ORIGINS`), ajout d'un `X-Request-Id` et journalisation structurée des refus `401`, `403` et `429` (utilisateur, route, ID requête) sans secret ni donnée de santé. | `backend/test/e2e/security-headers-logs.e2e-spec.ts` (vérification en-têtes, CORS et format des logs). | **traité (S9)** |