# Conception de l’API REST — Veillo

Vue d’ensemble des parcours et des 13 opérations de Veillo. Les YAML sont la référence contractuelle ; les guides par domaine détaillent les JSON et les règles.

- **Modèle et décisions :** [conception](design.md).
- **Statuts et en-têtes :** [revue HTTP](api-review.md).
- **Organisation des YAML :** [architecture OpenAPI](../openapi/architecture-api.md).
- **Génération et validation :** [outillage TP3](outillage-tp3.md).

Ces parcours décrivent la cible. Consulter le [backend](../backend/README.md) pour distinguer le code présent des fonctionnalités restant à développer.

## Contrats par domaine

- [Mesures : ingestion IoT et consultation](../openapi/measurements/measurements-contract.md).
- [Patients](../openapi/patients/patients-contract.md).
- [Alertes](../openapi/alerts/alerts-contract.md).
- [Consentements](../openapi/consents/consents-contract.md).
- [Seuils](../openapi/thresholds/thresholds-contract.md).
- [Cache HTTP des seuils](../openapi/cache/cache-contract.md).
- [Soignant : rôle interne, sans endpoint dédié en V1](../openapi/caregivers/caregivers-contract.md).

## Règles d’accès communes

Chaque type de client possède des scopes distincts : montre pour l’ingestion, patient pour ses consentements, soignant pour les consultations et la gestion de ses patients.

Toutes les routes du contrat exigent un JWT. La seule route publique est la sonde d’exploitation `GET /health/live`, hors contrat, sans donnée métier.

Le claim `scope` du jeton est une chaîne égale exactement à `montre`, `patient` ou `soignant`. Une valeur multiple comme `montre patient` est refusée. Les claims `iss`, `aud`, `exp` et `sub` sont exigés présents, `sub` non vide.

Après la vérification du jeton, l’API utilise le claim `sub` pour retrouver l’identité métier de l’appelant dans la table technique `identite_authentification`.

Elle identifie ainsi un patient ou un soignant ; une montre est rattachée à un seul patient. L’association est relue à chaque requête : la supprimer coupe l’accès dès la requête suivante.

- **`401` :** jeton absent ou invalide, claim obligatoire manquant, claim `scope` absent, vide, multiple ou inconnu, ou `sub` sans association (même si le scope est insuffisant).
- **`403` :** jeton bien formé dont le scope est insuffisant pour l’opération, ou dont le type d’identité est incompatible avec le scope.
- **`500` :** erreur interne hors vérification du jeton, générique et sans `WWW-Authenticate`. Toute exception de la vérification du jeton, JWKS inaccessible compris, donne `401` ([détail](design.md#7-sécurité)). Le contrat déclare cette réponse `500` (composant `InternalServerError`) sur toutes les opérations protégées, en V1 et en V2.

Ordre des contrôles : jeton, association du `sub` en base, scope et type (`403`), puis contrôles d’objet et de consentement (`404`).

La [conception](design.md#identité-dauthentification) détaille l’identité d’authentification ; l’[état du raccordement](../backend/README.md#routes-et-traitements-présents) est suivi dans le README backend.

Les collections ne retournent que les objets accessibles, quels que soient les filtres. Un filtre sur un patient hors périmètre donne une liste vide ; il ne donne aucun droit supplémentaire.

Le consentement doit être vérifié à chaque accès concerné, selon le [périmètre défini](design.md#périmètre-du-contrôle-du-consentement). Son absence exclut l’objet de la collection ou donne `404` en accès direct.

La [revue HTTP](api-review.md#règles-http-communes) précise la distinction entre `401`, `403` et `404`.

## 1. Ingestion des mesures

### `POST /measurements`

Le simulateur envoie un lot toutes les minutes pour un seul patient. `patientId`, `batchId` et `measurements` non vide sont obligatoires.

```text
émetteur authentifié → scope montre → patient autorisé
→ validation du lot → contrôle de batchId → enregistrement atomique
→ évaluation des seuils
```

Un relevé invalide fait rejeter tout le lot. Un `batchId` déjà enregistré donne `409`, même avec un contenu identique ; aucune nouvelle mesure n’est ajoutée.

Le [guide Mesures](../openapi/measurements/measurements-contract.md#1-envoyer-un-lot) contient le JSON complet et la signification des champs.

La montre n’envoie que pour son [patient associé](design.md#identité-dauthentification). Le stockage des lots et les garanties entre persistance et alertes restent à préciser dans la [conception](design.md#contrats-techniques).

## 2. Consultation des mesures

### `GET /patients/{patientId}/measurements`

Le soignant consulte une période de mesures pour un patient qu’il suit, avec un consentement valide. Le patient inexistant, non suivi ou sans consentement valide donne `404`.

Après les contrôles d’accès, l’API valide les filtres de période et de pagination, puis sélectionne les mesures.

Le [guide Mesures](../openapi/measurements/measurements-contract.md#5-consulter-les-mesures-dun-patient) décrit les paramètres et la réponse [paginée](design.md#pagination-des-collections).

## 3. Liste des patients

### `GET /patients`

Le soignant retrouve les patients liés par `SUIVRE`, avec leurs informations d’identité et une pagination. Un consentement actif est requis ; les patients sans consentement actif sont exclus avant pagination et comptage.

Le [guide Patients](../openapi/patients/patients-contract.md#lister-ses-patients) précise la représentation commune aux éléments de la liste et au détail, ainsi que la réponse [paginée](design.md#pagination-des-collections).

## 4. Détail d’un patient

### `GET /patients/{patientId}`

Le soignant consulte l’identité d’un patient suivi. Un patient inexistant, non suivi ou sans consentement actif donne `404`.

Voir le [guide Patients](../openapi/patients/patients-contract.md#lire-un-patient) pour les informations attendues et les points ouverts.

## 5. Consultation des alertes

### `GET /alerts`

La liste couvre les alertes actives et traitées des patients suivis. Les filtres patient, statut et période ne peuvent jamais élargir ce périmètre.

Le [guide Alertes](../openapi/alerts/alerts-contract.md#lister-les-alertes) présente `AlertSummary`, les filtres et la [pagination](design.md#pagination-des-collections).

Le suivi et un consentement actif sont requis ; les autres alertes sont exclues.

## 6. Consultation du détail d’une alerte

### `GET /alerts/{alertId}`

Le soignant consulte `AlertDetail` pour un patient suivi, avec un consentement valide. Une alerte inexistante ou inaccessible donne `404`, sans distinguer les causes.

Voir le [JSON du détail](../openapi/alerts/alerts-contract.md#lire-une-alerte) et les interprétations encore proposées pour `valeurSeuil` et `horodatage`.

## Notifications des alertes

```text
dépassement → alerte ACTIVE → notification push générique
→ le soignant consulte GET /alerts/{alertId}
```

Message prévu : « Une nouvelle alerte nécessite votre attention. Connectez-vous à Veillo pour la consulter. »

Aucune donnée de santé, identité de patient ou valeur mesurée ne doit figurer dans la notification. Seuls les soignants qui suivent le patient et disposent d’un consentement actif peuvent être sélectionnés comme destinataires.

Le sujet prévoit aussi un webhook signé. Son contrat et son articulation avec le push restent ouverts ; aucune livraison n’est implémentée.

## 7. Acquittement d’une alerte

### `PATCH /alerts/{alertId}`

Le soignant marque une alerte comme traitée avec `statut: TRAITEE`. L’alerte conserve son historique et ne peut pas être réactivée ; un nouvel appel sur une alerte déjà traitée donne `409`.

Le [guide Alertes](../openapi/alerts/alerts-contract.md#marquer-une-alerte-comme-traitée) décrit le corps et la réponse.

Le PATCH retourne le même détail que le GET et exige comme lui le suivi et un consentement actif ; sinon `404`.

## 8. Consultation des consentements

### `GET /patients/me/consents`

Le patient connecté consulte ses propres consentements. `me` vient de son identité authentifiée : aucun identifiant de patient n’est passé en paramètre.

Chaque consentement présente l’identité minimale du soignant concerné. Le [guide Consentements](../openapi/consents/consents-contract.md#consulter-ses-consentements) précise la réponse, l’état calculé et le retrait.

## 9. Retrait du consentement

### `DELETE /patients/me/consents/{consentId}`

Le patient retire une autorisation qui lui appartient. L’API conserve le consentement et la trace du retrait, puis bloque les accès futurs concernés sans supprimer les mesures ni leur historique.

Voir le [parcours de retrait](../openapi/consents/consents-contract.md#retirer-un-consentement).

Un consentement inexistant ou appartenant à autrui donne `404` ; un retrait répété conserve une date de fin déjà passée et renvoie aussi `204`.

## 10. Consultation des seuils

### `GET /patients/{patientId}/seuils`

Le soignant consulte les seuils actifs et inactifs du patient suivi. Chaque élément suit `Threshold` ; la réponse utilise `{ "items": [...] }`, sans pagination. Cette collection n’a pas d’ETag.

Voir le [guide Seuils](../openapi/thresholds/thresholds-contract.md#lister-les-seuils).

## 11. Détail d’un seuil

### `GET /patients/{patientId}/seuils/{seuilId}`

Le soignant lit un seuil appartenant au patient suivi et obtient son ETag. Après les contrôles d’accès, un `If-None-Match` correspondant donne `304` sans corps ; sinon, `200` renvoie le seuil.

Le [guide Seuils](../openapi/thresholds/thresholds-contract.md#lire-un-seuil) décrit le JSON. Le [contrat du cache](../openapi/cache/cache-contract.md) explique les comparaisons et les en-têtes.

## 12. Création d’un seuil

### `POST /patients/{patientId}/seuils`

Le soignant crée un seuil pour le patient de l’URL. Le backend l’active automatiquement et refuse la création si un seuil actif du même type existe déjà.

Le [guide Seuils](../openapi/thresholds/thresholds-contract.md#créer-un-seuil) présente les trois champs obligatoires et la validation des bornes. Le `201` renvoie `Threshold`, `Location` vers le GET individuel et l’ETag.

## 13. Modification d’un seuil

### `PATCH /patients/{patientId}/seuils/{seuilId}`

Le soignant transmet les bornes ou l’état à modifier, avec au moins un champ et `If-Match`. Le patient et le type de mesure ne sont pas modifiables.

L’API vérifie les accès, puis les préconditions, avant le contenu et les conflits métier. Elle valide les bornes après combinaison avec les valeurs conservées et maintient l’unicité du seuil actif. Désactiver conserve le seuil.

Le [guide Seuils](../openapi/thresholds/thresholds-contract.md#modifier-un-seuil) contient les exemples et la [transaction prévue](../openapi/thresholds/thresholds-contract.md#requêtes-conditionnelles-etag).

Le suivi et un consentement `ACTIF` sont obligatoires pour les quatre opérations Seuils ; sinon `404`.
