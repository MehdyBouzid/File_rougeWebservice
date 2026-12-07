# Threat Model — API Veillo (Télésuivi de patients)

## 1. Périmètre et actifs critiques

L'API REST **Veillo** (NestJS / PostgreSQL) assure l'ingestion de mesures physiologiques (simulateur/montre connectée) et leur consultation/gestion par les soignants et les patients.

### Actifs à protéger
* **Données de santé à caractère personnel (Données sensibles RGPD / HDS)** : mesures physiologiques (`measurements`), alertes cliniques (`alerts`), seuils médicaux (`thresholds`), identités des patients (`patients`).
* **Consentements patients (`consents`)** : autorisations d'accès et de traitement des données.
* **Jetons d'authentification OAuth 2.0 / JWT** : porteurs des rôles/scopes (`montre`, `patient`, `soignant`).
* **Disponibilité du service d'ingestion et d'alerte** : continuité de réception des mesures et notification des seuils critiques.

### Surface d'exposition (Endpoints)
* `GET /patients`, `GET /patients/:patientId` (scope `soignant`)
* `GET /patients/:patientId/seuils`, `GET /patients/:patientId/seuils/:seuilId`, `POST /patients/:patientId/seuils`, `PATCH /patients/:patientId/seuils/:seuilId` (scope `soignant`)
* `GET /alerts`, `GET /alerts/:alertId`, `PATCH /alerts/:alertId` (scope `soignant`)
* `POST /measurements` (scope `montre`), `GET /patients/:patientId/measurements` (scope `soignant`)
* `GET /patients/me/consents`, `DELETE /patients/me/consents/:consentId` (scope `patient`)

---

## 2. Identification des menaces (OWASP API Security Top 10)

| ID | Menace | Catégorie OWASP API | Scénario d'attaque | Impact | Priorité |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M-01** | **Absence de limitation de débit (Rate Limiting)** | API4:2023 — Unrestricted Resource Consumption | Un client ou un attaquant envoie un volume massif de requêtes sur les endpoints d'ingestion (`POST /measurements`) ou de lecture, saturant le pool PostgreSQL et dégradant le service. | Indisponibilité de la collecte des mesures et retard sur les alertes médicales (Critique). | **P1 (Haute)** |
| **M-02** | **Injection de propriétés non autorisées (Mass Assignment)** | API3:2023 — Broken Object Property Level Authorization | Un appelant envoie des champs non prévus ou réservés (`idSeuil`, `patientId`, `role`, champs internes) sur les endpoints d'écriture, notamment `PATCH /patients/:patientId/seuils/:seuilId` où le corps est typé `unknown` sans DTO validé. | Altération d'attributs internes ou contournement des règles métier d'intégrité (Élevé). | **P1 (Haute)** |
| **M-03** | **Mauvaise configuration HTTP et absence de journalisation des refus d'accès** | API8:2023 — Security Misconfiguration & API10/Logging | Exposition d'en-têtes HTTP par défaut (`X-Powered-By`), absence d'en-têtes de durcissement (`nosniff`, `HSTS`), CORS permissif, et absence de trace d'audit lors des rejets `401`, `403` et `429`. | Surface d'attaque élargie côté navigateur et incapacité à détecter des tentatives d'intrusion ou de brute-force (Moyen/Élevé). | **P1 (Haute)** |
| **M-04** | **Accès non autorisé aux données d'un autre patient (IDOR / BOLA)** | API1:2023 — Broken Object Level Authorization | Un soignant authentifié tente d'accéder à `/patients/:patientId/...` d'un patient pour lequel il n'a pas de consentement actif. | Fuite de données médicales confidentielles (Critique). | **P2 (Protégé par architecture)** |
| **M-05** | **Élévation de privilèges entre rôles (BFLA)** | API5:2023 — Broken Function Level Authorization | Un jeton avec le scope `montre` tente d'appeler les routes `soignant` ou `patient`. | Accès ou modification illégitime de données cliniques (Critique). | **P2 (Protégé par Guards)** |

---

## 3. Plan de traitement et suivi des 3 menaces prioritaires (TP S9)

Les trois menaces prioritaires retenues pour le durcissement de l'API sont **M-01**, **M-02** et **M-03**.

| Menace | Mesure corrective | Preuve / Test associé | Statut       |
| :--- | :--- | :--- |:-------------|
| **M-01 : Rate Limiting** (`API4:2023`) | Mise en place d'un limiteur de débit global (`@nestjs/throttler`) indexé par identifiant utilisateur authentifié (ou IP pour les routes publiques), renvoyant `HTTP 429` au format `application/problem+json` avec l'en-tête `Retry-After`. | `backend/test/e2e/rate-limit.e2e-spec.ts` ($N+1$ requêtes -> `429` + `Retry-After`). | **Traité**   |
| **M-02 : Mass Assignment** (`API3:2023`) | Typage strict de tous les corps d'écriture avec des DTOs dédiés (`PatchThresholdDto` sur `PATCH /patients/:patientId/seuils/:seuilId`), couplé au `ValidationPipe` global (`whitelist: true`, `forbidNonWhitelisted: true`) et `additionalProperties: false` dans OpenAPI. | `backend/test/e2e/validation.e2e-spec.ts` (rejet `400` sur champ réservé/inconnu). | **Traité** |
| **M-03 : Configuration HTTP & Logs de sécurité** (`API8:2023`) | Ajout de `helmet` (`X-Content-Type-Options: nosniff`, `Strict-Transport-Security`), restriction CORS par liste blanche (`CORS_ORIGINS`), ajout d'un `X-Request-Id` et journalisation structurée des refus `401`, `403` et `429` (utilisateur, route, ID requête) sans secret ni donnée de santé. | `backend/test/e2e/security-headers-logs.e2e-spec.ts` (vérification en-têtes, CORS et format des logs). | **Traité** |