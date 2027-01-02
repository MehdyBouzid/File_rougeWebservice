# Conception — Veillo, télésuivi de patients

## 1. Présentation de l’architecture

Veillo simule le télésuivi hospitalier de patients à domicile.

Les données sont fictives ; le simulateur transmettra les mesures à l’API NestJS/TypeScript, qui les stockera dans PostgreSQL et gérera seuils, alertes et accès autorisés.

Ce document décrit le modèle et les décisions, pas un backend métier terminé.

Le [README](../README.md) présente l’état réel et les commandes. **Aucun frontend n’est à développer par l’équipe** : une application mobile externe appellera l’API.

## 2. Responsabilités des composants

- **Simulateur IoT :** simuler des montres connectées, produire des mesures fictives et les transmettre par lots toutes les minutes. Il n’accédera pas directement à la base. Sa technologie et son organisation interne restent à définir.
- **API REST NestJS/TypeScript :** recevoir et valider les données, appliquer les règles métier et la sécurité, gérer la persistance et exposer les opérations HTTP.
- **PostgreSQL :** conserver patients, soignants, mesures, seuils, alertes et consentements. L’[architecture backend](../backend/architecture-backend.md#composants-communs-et-persistance) explique le lien entre le modèle, les Entities et les migrations.
- **Application mobile externe :** appeler l’API en tant que client, sans faire partie des composants développés par l’équipe.

## 3. Échanges prévus

Le simulateur et le client mobile communiqueront avec l’API en **HTTP/JSON**. Le simulateur enverra les lots ; le client mobile utilisera les opérations de consultation et de gestion selon ses droits.

`Simulateur → HTTP/JSON → API → PostgreSQL`. L’accès PostgreSQL reste interne au backend.

La documentation API se répartit en deux documents :

- [api.md](api.md) : vue d’ensemble des opérations et des parcours.
- [api-review.md](api-review.md) : justification des réponses HTTP et points à valider.

Les [guides par ressource](../openapi/architecture-api.md#se-repérer) expliquent les JSON et les particularités métier. Les YAML sources restent la référence contractuelle.

Les requêtes Bruno du TP1 explorent httpbin et HAPI FHIR. Elles ne constituent pas le contrat de Veillo et n’imposent pas FHIR comme format métier.

## 4. Modélisation des données

Le MCD, réalisé avec Mocodo, comporte **6 entités et 8 associations**. Aucune association ne possède d’attribut.

- [MCD : entités et associations métier](images/veillo-mcd.png).
- [MLD : tables et relations](images/veillo-mld.png).
- [MPD : colonnes, types, contraintes et index PostgreSQL](images/veillo-mpd.png).

**Table technique `lot_mesure`** — le MLD et le MPD comptent **9 tables** : les 6 entités, les 2 tables de jointure (`SUIVRE`, `RECEVOIR`) et `lot_mesure`. Cette dernière n’est pas une entité métier et n’apparaît pas au MCD, qui reste inchangé.

Elle garantit l’idempotence de l’ingestion : la clé primaire est `batch_id` (`VARCHAR(255)`), avec `id_patient` en clé étrangère vers `PATIENT` et `created_at` (`TIMESTAMP WITH TIME ZONE`, non nul, `DEFAULT NOW()`). Un `batch_id` déjà reçu est refusé par un `409`.

**Précision des types temporels du MPD** — `MESURE.horodatage`, `ALERTE.horodatage` et `LOT_MESURE.created_at` utilisent `TIMESTAMP WITH TIME ZONE` (instants). `CONSENTEMENT.date_debut` et `date_fin` utilisent `TIMESTAMP WITHOUT TIME ZONE`, avec la convention UTC du projet. `PATIENT.date_naissance` reste de type `DATE`.

Ces précisions explicitent les migrations et Entities existantes, sans changer les colonnes ni les relations.

Ces modèles décrivent la conception. L’existence des tables sur un poste se vérifie dans PostgreSQL et dans l’historique des migrations.

### Relations entre les données

Dans le MPD, Consentement référence Patient et Soignant ; Mesure, Seuil et `lot_mesure` référencent Patient, et Alerte référence Mesure et Seuil (clés étrangères). L’`email` du soignant porte une contrainte d’unicité (`UQ`).

`SUIVRE`, table de jointure d’une relation plusieurs-à-plusieurs, relie les patients à leurs soignants sans devenir automatiquement une ressource HTTP.

### Diagramme de classes Mermaid

Ce diagramme est une représentation UML du modèle conceptuel, et non un schéma physique PostgreSQL.

```mermaid
classDiagram
    class PATIENT {
        +id_patient
        +nom
        +prenom
        +date_naissance
    }

    class SOIGNANT {
        +id_soignant
        +nom
        +prenom
        +specialite
        +email
    }

    class CONSENTEMENT {
        +id_consentement
        +date_debut
        +date_fin
    }

    class MESURE {
        +id_mesure
        +horodatage
        +frequence_cardiaque
        +spo2
        +pas
    }

    class SEUIL {
        +id_seuil
        +type_mesure
        +valeur_min
        +valeur_max
        +actif
    }

    class ALERTE {
        +id_alerte
        +horodatage
        +valeur_seuil
        +statut
    }

    PATIENT "1" -- "0..*" CONSENTEMENT : DONNER
    SOIGNANT "1" -- "0..*" CONSENTEMENT : CONCERNER
    PATIENT "0..*" -- "0..*" SOIGNANT : SUIVRE
    PATIENT "1" -- "0..*" MESURE : POSSEDER
    PATIENT "1" -- "0..*" SEUIL : AVOIR_SEUIL
    MESURE "1" -- "0..*" ALERTE : DECLENCHER
    SEUIL "1" -- "0..*" ALERTE : PROVOQUER
    SOIGNANT "0..*" -- "0..*" ALERTE : RECEVOIR
```

### Le modèle Mocodo

Source Mocodo du MCD.

```text mocobo
%% Veillo - MCD (sujet 6 : telesuivi patient)

CONSENTEMENT: id_consentement, date_debut, date_fin
DONNER, 0N PATIENT, 11 CONSENTEMENT
PATIENT: id_patient, nom, prenom, date_naissance
AVOIR_SEUIL, 0N PATIENT, 11 SEUIL
SEUIL: id_seuil, type_mesure, valeur_min, valeur_max, actif

CONCERNER, 0N SOIGNANT, 11 CONSENTEMENT
SUIVRE, 0N PATIENT, 0N SOIGNANT
POSSEDER, 0N PATIENT, 11 MESURE
:
PROVOQUER, 0N SEUIL, 11 ALERTE

SOIGNANT: id_soignant, nom, prenom, specialite, email
:
MESURE: id_mesure, horodatage, frequence_cardiaque, spo2, pas
DECLENCHER, 0N MESURE, 11 ALERTE
ALERTE: id_alerte, horodatage, valeur_seuil, statut

:
RECEVOIR, 0N SOIGNANT, 0N ALERTE
:
```

### Choix de conception retenus

- **Suivi :** plusieurs soignants par patient et inversement. Aucun historique des suivis, car les fonctionnalités demandées n’en ont pas besoin ; seul le suivi actuel est représenté.
- **Mesures :** une mesure appartient à un patient et regroupe fréquence cardiaque, SpO₂, nombre de pas et horodatage. Elle peut dépasser plusieurs seuils.
- **Lots :** un lot reçu est enregistré dans la table technique `lot_mesure` (voir ci-dessus). Un `batchId` déjà reçu est refusé par un `409`, sans entité ni association supplémentaire au MCD.
- **Seuils :** un minimum et un maximum par patient et type de mesure pour repérer les valeurs anormales. Un seul seuil actif est autorisé pour un même patient et un même type de mesure ; un seuil désactivé est conservé.
- **Alertes :** chaque alerte est liée à une mesure et à un seuil. Pour garder le modèle simple, aucune date d’envoi ou de lecture n’est conservée. `RECEVOIR` autorise zéro à plusieurs destinataires ; le minimum attendu reste à confirmer.
- **Consentement :** il relie un patient et un soignant. `date_debut` marque le début de validité ; `date_fin` indique la fin ou le retrait. Le consentement retiré et la trace de son retrait sont conservés, sans supprimer l’historique des données. Cela ne définit pas un historique complet des renouvellements et retraits successifs.

## 5. Modèle de ressources REST

```mermaid
flowchart TD
    %% Veillo : modèle de ressources REST, établi à partir des 13 endpoints de docs/api.md
    %% Trait plein : hiérarchie d'URI (sous-ressource réellement définie)
    %% Pointillés : référence métier ou information associée retournée par l'API

    SOI(["<b>Soignant</b><br/>appelant authentifié<br/>aucune URI exposée"])
    PAT["<b>Patients</b><br/>/patients<br/>/patients/{patientId}"]
    ALE["<b>Alertes</b><br/>/alerts<br/>/alerts/{alertId}"]
    CON["<b>Consentements</b><br/>/patients/me/consents<br/>/patients/me/consents/{consentId}"]
    MES["<b>Mesures</b><br/>/patients/{patientId}/measurements<br/><i>+ /measurements (ingestion)</i>"]
    SEU["<b>Seuils</b><br/>/patients/{patientId}/seuils<br/>/patients/{patientId}/seuils/{seuilId}"]

    %% Hiérarchie des URI
    PAT -->|"sous-ressource<br/>(me = patient connecté)"| CON
    PAT -->|"sous-ressource"| MES
    PAT -->|"sous-ressource"| SEU

    %% Références métier et informations associées
    SOI -.->|"suit (SUIVRE)<br/>filtre /patients et /alerts"| PAT
    SOI -.->|"RECEVOIR (MCD)<br/>sans URI, destinataires à définir"| ALE
    ALE -.->|"patientId<br/>retourné et filtrable"| PAT
    ALE -.->|"valeur mesurée<br/>retournée, sans id"| MES
    ALE -.->|"valeur du seuil<br/>retournée, sans id"| SEU
    CON -.->|"identité minimale<br/>du soignant retournée"| SOI

    %% Légende
    subgraph LEG["Légende"]
        direction LR
        L1[" "] -->|"hiérarchie d'URI"| L2[" "]
        L3[" "] -.->|"référence ou info retournée"| L4[" "]
    end

    classDef ressource fill:#eef4ff,stroke:#3b6fd8,stroke-width:1.5px,color:#13284f
    classDef implicite fill:#f5f5f5,stroke:#888,stroke-width:1px,stroke-dasharray:4 3,color:#333
    classDef point fill:none,stroke:none,color:transparent
    class PAT,MES,SEU,CON,ALE ressource
    class SOI implicite
    class L1,L2,L3,L4 point
```

## 6. Règles métier

L’API devra appliquer les règles suivantes, que le MCD ne suffit pas à exprimer :

- **Mesures :** recevoir les lots du simulateur et associer chaque mesure au patient concerné.
- **Seuils :** comparer les mesures aux seuils applicables du même patient. Un seul seuil actif est autorisé par patient et type de mesure. La création ou l’activation est refusée si un autre seuil actif du même type existe déjà ; la désactivation conserve le seuil.
- **Alertes :** créer une alerte `ACTIVE` lorsqu’une mesure dépasse un seuil applicable. L’alerte est liée à cette mesure et à ce seuil, qui doivent appartenir au même patient. Une mesure peut déclencher plusieurs alertes. Le soignant peut passer le statut à `TRAITEE` ; une alerte traitée reste dans l’historique et ne peut pas être réactivée.
- **Destinataires :** prévenir les soignants concernés par notification push, avec un message générique sans donnée de santé, selon [api.md](api.md#notifications-des-alertes). Seuls les soignants qui suivent le patient et disposent d’un consentement actif de ce patient à l’instant de création de l’alerte peuvent être sélectionnés. Cette règle limite la diffusion aux soignants autorisés.
- **Consentement :** relier un patient et un soignant et vérifier sa validité lors des consultations concernées. Son retrait empêche immédiatement les accès concernés.
- **Accès aux mesures :** un soignant doit posséder les droits nécessaires, suivre le patient et disposer d’un consentement valide de ce patient.

### Contrat des mesures

Chaque relevé contient obligatoirement `horodatage`, `frequenceCardiaque`, `spo2` et `pas`, sans valeur `null`. Les trois mesures sont des entiers, avec des bornes inclusives :

- `frequenceCardiaque` : de `0` à `32767`.
- `spo2` : de `0` à `100`.
- `pas` : de `0` à `2147483647`, depuis le relevé précédent.

Zéro est accepté pour chaque mesure ; il ne signifie pas une donnée absente. Les maxima `32767` et `2147483647` sont des capacités PostgreSQL.

La non-négativité et la borne SpO₂ à `100` reprennent les validations et contraintes SQL existantes, sans ajouter de règle médicale.

Le lot exige `patientId` et `batchId` sous forme de chaînes non vides, ainsi qu’un tableau `measurements` non vide. `batchId` est limité à 255 caractères (`VARCHAR(255)`), sans format UUID imposé.

Les propriétés inconnues sont refusées dans le lot et dans chaque relevé. Aucun nettoyage automatique des chaînes n’est ajouté.

**Justification** — aligner les échanges sur les DTO et le stockage existants évite qu’un lot déclaré conforme soit rejeté pour une contrainte non documentée. Les routes et l’atomicité du lot sont conservées.

### Représentation des patients

La liste et le détail utilisent un seul DTO de sortie `Patient`, contenant uniquement `patientId`, `nom`, `prenom` et `dateNaissance`. La date de naissance aide le soignant à identifier le patient et à contextualiser son suivi.

Cette représentation commune simplifie l’implémentation et limite les données exposées aux informations nécessaires.

Le backend construit explicitement le DTO ; il ne renvoie ni l’Entity ni ses relations. La liste suit la [pagination des collections](#pagination-des-collections).

Les quatre propriétés sont obligatoires dans le JSON, même lorsque leur valeur est `null` :

- `patientId` : chaîne au format UUID, non nullable. Ce format concerne uniquement `Patient.patientId`, sans modifier le schéma `Identifier` partagé ni `batchId`.
- `nom` et `prenom` : chaînes de 100 caractères maximum ou `null`.
- `dateNaissance` : chaîne au format `date` (`YYYY-MM-DD`) ou `null`.

Ces contraintes alignent le contrat sur les types PostgreSQL du MPD, de la migration et de l’Entity : `UUID`, `VARCHAR(100)` et `DATE`. Aucune contrainte de nom non vide, d’âge ou de date passée n’est ajoutée.

### Représentation des consentements

La liste des consentements du patient connecté est un objet contenant un tableau `items`, sans pagination. Chaque élément contient obligatoirement :

| Propriété | Contenu |
|---|---|
| `consentId` | Identifiant du consentement. |
| `soignant` | Objet limité à `soignantId`, `nom` et `prenom` ; le nom et le prénom acceptent `null`. |
| `dateDebut` | Début de validité. |
| `dateFin` | Fin de validité ou retrait. |
| `etat` | État du consentement. |

Aucune autre propriété n’est admise dans un consentement ni dans `soignant`. Le Repository Consentement lit les données reliées, puis le backend construit explicitement le DTO de sortie, sans renvoyer l’Entity.

**Justification** — l’identité minimale permet au patient d’identifier la personne concernée avant de retirer son consentement.

Cette représentation imbriquée n’expose pas le profil complet du soignant : ni e-mail, ni spécialité, ni autres relations, et aucun endpoint Soignant n’est ajouté.

Les dates sont des chaînes ISO 8601 UTC (format `date-time`) ou `null`. Les colonnes `TIMESTAMP WITHOUT TIME ZONE` existantes suivent la convention UTC, sans modification du MPD.

- **État calculé :** `ACTIF` si `dateDebut` est renseignée et atteinte, et si `dateFin` est absente ou strictement future ; `INACTIF` sinon. À l’instant exact de fin, le consentement est inactif. Aucune colonne `etat` n’est ajoutée.
- **Retrait :** conserver la ligne et enregistrer l’instant courant UTC dans `dateFin`, puis répondre `204` sans corps. Une fin future est ramenée à maintenant ; une fin déjà passée ou égale à maintenant n’est pas modifiée, même lors d’un nouvel appel. Le verrou transactionnel préserve cette date face aux retraits concurrents.
- **Retrait et écritures du soignant :** la création ou la modification d’un seuil et l’acquittement d’une alerte verrouillent les consentements actifs candidats du couple, dans leur transaction. Leur validité est réévaluée après l’attente du verrou ; un consentement retiré ou expiré ne permet plus l’écriture (`404` si aucun autre n’est actif). Si l’écriture a déjà acquis ses verrous, le retrait attend sa fin. Plusieurs consentements actifs sont admis et un seul encore valide suffit à fonder l’accès. Les lectures n’ont pas besoin de ce verrou.
- **Lectures Patients :** `GET /patients` et `GET /patients/{patientId}` exigent à la fois le suivi et un consentement actif pour ce même couple patient–soignant. Le filtre précède pagination et comptage ; un détail inaccessible donne `404`.

**Justification** — une règle temporelle commune évite un état stocké qui pourrait devenir obsolète.

La conservation de la date de fin rend le retrait répétable sans effacer sa trace. `INACTIF` ne distingue pas expiration, retrait et début non atteint : le modèle ne les sépare pas.

### Seuils : accès et historique

- **Liste :** `{ "items": [...] }`, sans pagination, avec les seuils actifs et inactifs du patient.
- **Accès :** les quatre opérations exigent le suivi du patient et un consentement `ACTIF` pour le même couple patient–soignant. Sans accès, répondre `404`. Les écritures le vérifient dans leur transaction et verrouillent le consentement (voir [Retrait et écritures du soignant](#représentation-des-consentements)).
- **Historique :** plusieurs seuils inactifs du même type sont autorisés pour un patient ; un seul peut être actif, selon l’index unique partiel existant.

**Justification** — une liste simple suffit pour consulter la configuration du patient. La même règle d’accès protège lecture et écriture. Conserver les seuils inactifs préserve l’historique sans modifier le modèle de données.

### Pagination des collections

Les listes des patients, des mesures et des alertes partagent la même structure JSON, dont toutes les propriétés sont obligatoires :

| Propriété | Contenu |
|---|---|
| `items` | Éléments de la page : `Patient`, `Measurement` ou `AlertSummary`. |
| `page` | Numéro de la page demandée, à partir de `0` (valeur par défaut). |
| `size` | Taille de page demandée : entre `1` et `100`, `50` par défaut. |
| `totalItems` | Nombre d’éléments accessibles correspondant aux filtres. |
| `totalPages` | Nombre de pages ; `0` si aucun élément ne correspond. |
| `links` | URL relatives `self`, `next` et `prev`. |

- **Pagination par offset :** l’API saute `page × size` éléments, puis lit au plus `size` éléments.
- **Liens :** ils conservent les filtres actifs. `next` et `prev` valent `null` lorsqu’aucune page correspondante n’existe. Au-delà de la dernière page, `items` est vide et `prev` désigne la dernière page existante.
- **Accès :** le filtrage des données accessibles précède la pagination et le comptage. Les totaux ne doivent jamais révéler un objet hors périmètre.

**Justification** — ce format et son [générateur de liens](../backend/src/common/http/pagination.util.ts) existaient déjà pour les mesures et les alertes.

Les trois collections restent cohérentes sans réécriture, le client reçoit des liens prêts à suivre et l’offset permet d’atteindre directement une page. En contrepartie, une donnée ajoutée entre deux lectures peut décaler les éléments d’une page à l’autre.

Cette décision ne s’applique pas aux listes des consentements et des seuils.

### Tri des collections paginées

L’ordre est fixe, sans paramètre de tri dans l’API :

| Collection | Ordre |
|---|---|
| Patients | `nom` croissant, puis `prenom` croissant, puis `patientId` croissant. Les noms et prénoms `null` sont placés en dernier. |
| Mesures | `horodatage` décroissant, puis identifiant de la mesure croissant. |
| Alertes | `horodatage` décroissant, puis `alertId` croissant. |

**Justification** — l’ordre alphabétique permet au soignant de parcourir la liste de ses patients.

Les mesures et alertes les plus récentes apparaissent en premier, selon le tri déjà implémenté. L’identifiant en dernier critère départage les égalités et garde un ordre stable entre les pages.

Aucun classement personnalisé des accents et des majuscules n’est ajouté : leur ordre dépend de la configuration PostgreSQL.

### Cache HTTP des seuils : décisions retenues

Ces décisions sont retenues dans le contrat. L’état d’implémentation des Seuils est dans [Routes et traitements présents](../backend/README.md#routes-et-traitements-présents).

Le [contrat du cache](../openapi/cache/cache-contract.md) détaille les échanges.

- **Périmètre :** le `GET` individuel, le `POST` et le `PATCH` d’un seuil renvoient un `ETag`. La liste des seuils n’en a pas pour l’instant.
- **Validateur :** `ETag` fort calculé depuis la représentation, sans colonne de version.
- **Lecture :** `If-None-Match` est accepté sur le `GET` individuel, avec une comparaison faible ; une correspondance donne `304` sans corps.
- **Modification :** `If-Match` est obligatoire sur le `PATCH`, avec une comparaison forte ; son absence donne `428`, une valeur périmée `412`.
- **Ordre des contrôles :** `401 → 403 → 404 → 428 → 412 → 400 ou 409`.
- **Atomicité :** la vérification du seuil et sa modification doivent rester atomiques. La transaction, le verrou `SELECT … FOR UPDATE` et l’index unique partiel sont décrits dans le [guide des seuils](../openapi/thresholds/thresholds-contract.md#requêtes-conditionnelles-etag), avec leur état d’implémentation.

## 7. Sécurité

**Choix retenu : OAuth 2.0 avec des jetons d’accès JWT.** Les scopes seront distincts pour les montres, les patients et les soignants.

Trois notions à distinguer :

- **Authentification :** identifier l’appelant.
- **Autorisation :** vérifier ses permissions et ses droits sur les ressources demandées. Un scope précise les actions autorisées, pas les patients concernés.
- **Consentement :** autorisation donnée par un patient à un soignant pour accéder à ses données.

**Vérification du jeton, imposée par le TP S8** — l’API vérifie les jetons et n’en émet aucun. Il n’y a pas de route d’émission. Toutes les routes du contrat exigent un JWT ; la seule route publique est la sonde d’exploitation `GET /health/live`, hors contrat, qui ne reçoit aucun jeton et ne retourne aucune donnée métier. L’API vérifie la signature avec la clé publique (JWKS), impose côté serveur l’algorithme asymétrique RS256 et refuse `none`.

Elle exige les claims `iss`, `aud`, `exp` et `sub` présents, `sub` non vide, et contrôle la valeur de `iss`, `aud` et `exp`. Toute exception de la vérification du jeton donne `401` `application/problem+json` avec `Bearer error="invalid_token"`, jamais `500` : jeton malformé, signature invalide, expiré, `iss` ou `aud` incorrect, `alg` `none` ou autre algorithme, claim manquant, `kid` inconnu, `scope` non conforme, et échec de récupération du JWKS (délai dépassé, réseau, réponse invalide). Les erreurs hors vérification du jeton donnent un `500` générique, sans `WWW-Authenticate` ni détail : panne PostgreSQL pendant la résolution de l’identité, route protégée sans `@RequiredScope`, identité incohérente en base. L’accès reste refusé dans tous les cas. L’identité (`sub`) et les droits viennent uniquement du jeton vérifié, jamais du corps ni d’un paramètre. Le backend contrôle ensuite le scope, les droits sur l’objet et le consentement à chaque accès concerné.

**Configuration :** l’émetteur, l’audience et l’URL du JWKS viennent des variables `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` et `AUTH_JWT_JWKS_URL`, sans valeur par défaut. L’algorithme RS256 est imposé. L’URL du JWKS est en HTTPS lorsque `NODE_ENV=production` ; HTTP reste admis en développement et en test. L’émetteur et l’audience ne peuvent ni commencer ni finir par un espace.

Codes d’accès retenus, selon les exigences du formateur :

- `401` : authentification absente ou invalide.
- `403` : appelant authentifié dont le rôle ou le scope est insuffisant (BFLA). Les clients montre, patient et soignant ont des scopes distincts.
- `404` : objet inexistant ou hors du périmètre autorisé (BOLA), en lecture comme en écriture. Un soignant n’accède qu’à ses patients (`SUIVRE`) et un patient qu’à ses consentements.
- Les collections ne retournent que les objets accessibles, quels que soient les filtres.

### Identité d’authentification

L’identité d’authentification est séparée de l’identité métier. Une table technique unique, `identite_authentification`, associe le `sub` du jeton à un patient ou à un soignant.

- **Un seul émetteur JWT (hypothèse actuelle) :** `sub` suffit à identifier l’appelant parce que l’API n’accepte qu’un `iss`. Accepter un second émetteur imposerait de revoir cette clé.
- **Trois types :** `MONTRE` et `PATIENT` désignent un patient, `SOIGNANT` désigne un soignant. Une montre est rattachée à un seul patient.
- **Vérification à chaque requête :** après le jeton, l’API relit l’association en base. La supprimer coupe l’accès dès la requête suivante, même si le jeton n’a pas expiré.
- **Droits :** le claim `scope` est une chaîne égale exactement à `montre`, `patient` ou `soignant` (convention OAuth). Une valeur multiple comme `montre patient` est refusée, non tronquée. Sa cohérence avec le type enregistré en base est vérifiée à chaque requête.
- **Scope unique :** les trois types de clients ont des responsabilités distinctes et aucun flux métier actuel ne demande de cumuler plusieurs scopes. Ce choix respecte KISS, YAGNI et le moindre privilège.
- **Ordre des contrôles :** jeton vérifié, lecture de l’association du `sub` en base, scope et type (`403`), puis contrôles d’objet et de consentement (`404`).
- **Refus :** `sub` sans association → `401`, même si le scope est insuffisant. Claim `scope` absent, vide, multiple ou inconnu → `401` (le jeton ne respecte pas le contrat de l’API). `403` seulement pour un jeton bien formé dont le scope est insuffisant pour l’opération, ou dont le type d’identité en base est incompatible avec ce scope.
- **Ingestion :** `patientId` désigne la cible. S’il diffère du patient associé à la montre → `404`.

Aucune route ne gère ces associations. Écrire dans la table revient à accorder un accès.

### Réponses de refus (RFC 6750)

| Situation | Statut | `WWW-Authenticate` |
|---|---|---|
| Aucun jeton Bearer | `401` | `Bearer` |
| Jeton invalide (claims obligatoires ou `scope` non conforme compris), JWKS inaccessible, ou `sub` sans association | `401` | `Bearer error="invalid_token"` |
| Jeton bien formé : scope insuffisant, ou type d’identité incompatible | `403` | `Bearer error="insufficient_scope"` |
| Objet inaccessible ou consentement absent | `404` | aucun |
| Erreur interne hors vérification du jeton | `500` | aucun |

Les erreurs ne révèlent ni la cause précise du rejet, ni le jeton, ni le `sub`, ni l’existence d’une identité ou d’un objet.

### Modèle de l’identité d’authentification (implémenté)

L’état d’avancement (implémenté, testé, raccordé) est suivi dans le [README du backend](../backend/README.md#tp-s8--authentification-et-autorisation).

- **MCD :** inchangé, il s’agit d’une donnée technique.
- **MLD :** `identite_authentification (sub, type, #id_patient, #id_soignant)`, clé primaire `sub`.
- **MPD :** `sub VARCHAR(255)`, `type VARCHAR(8) NOT NULL`, `id_patient UUID` et `id_soignant UUID`. Contraintes : clé primaire `pk_identite_authentification` ; `chk_identite_authentification_type` limite `type` à `MONTRE`, `PATIENT`, `SOIGNANT` ; `chk_identite_authentification_cible` impose `id_patient` seul pour `MONTRE` et `PATIENT`, `id_soignant` seul pour `SOIGNANT` ; clés étrangères `fk_identite_authentification_patient` et `fk_identite_authentification_soignant` en `NO ACTION` ; index `idx_identite_authentification_patient` et `idx_identite_authentification_soignant`.
- **Migration :** `1794929035075-CreateAuthIdentities` crée la table et ses contraintes, sans modifier les tables existantes. L’entité `AuthIdentity` est enregistrée dans le registre TypeORM (clé `auth-jwt`).

### Matrice rôles × actions

Chaque type de client a son propre scope. « Non » donne `403` ; « oui » reste soumis au contrôle d’objet (`404` en accès direct, exclusion d’une collection) et au consentement.

| Action | montre | patient | soignant | Contrôle d’objet | Consentement |
|---|---|---|---|---|---|
| Envoyer un lot de mesures | oui | non | non | patient associé à l’identité de la montre | non exigé |
| Lister et consulter les patients | non | non | oui | suivi | exigé |
| Consulter les mesures d’un patient | non | non | oui | suivi | exigé |
| Lister les alertes | non | non | oui | suivi | exigé |
| Consulter une alerte | non | non | oui | suivi | exigé |
| Acquitter une alerte | non | non | oui | suivi | exigé |
| Consulter, créer et modifier les seuils | non | non | oui | suivi, seuil du patient | exigé |
| Consulter et retirer ses consentements | non | oui | non | consentements du patient connecté | sans objet |

Le consentement concerne l’accès du soignant aux données, pas leur collecte par la montre. Voir le [périmètre du contrôle du consentement](#périmètre-du-contrôle-du-consentement).

Les réponses seront limitées aux données nécessaires. Aucune donnée de santé sensible ne devra figurer dans les logs, y compris dans les messages d’erreur.

Pour le mobile, **Authorization Code avec PKCE reste une option recommandée à étudier**. Fournisseur et flux restent à valider.

Le TP S8 permet de développer et tester sans serveur d’autorisation, avec des jetons de test ; brancher un serveur comme Keycloak y est optionnel.

## 8. Décisions restant à clarifier

Ces points restent ouverts : ce ne sont pas des décisions validées.

### Consentements

- Définir les modalités de renouvellement d’un consentement après son retrait ; plusieurs consentements actifs pour un même couple sont déjà admis.

### Périmètre du contrôle du consentement

Un soignant doit suivre le patient **et** disposer d’un consentement actif de ce patient :

- **Accès concernés :** `GET /patients`, `GET /patients/{patientId}`, `GET /patients/{patientId}/measurements`, les trois opérations Alertes (liste, consultation, acquittement) et les quatre opérations Seuils.
- **Consentements du patient connecté :** `GET /patients/me/consents` repose sur son authentification pour retrouver ses propres consentements, sans contrôle d’un consentement accordé à un soignant.
- **Collecte par la montre :** `POST /measurements` n’exige aucun consentement. La montre doit être authentifiée et n’envoyer que pour son patient rattaché.

Sans consentement actif : `404` en accès direct, exclusion d’une collection.

**État du code** — toutes les ressources appliquent la règle de consentement actif validée (`dateDebut` vide → `INACTIF`, instant UTC), dont les trois routes Alertes.

### Cache HTTP des seuils

Les [décisions retenues](#cache-http-des-seuils--décisions-retenues) sont dans les règles métier. Restent à valider :

- l’algorithme de l’`ETag` et la sérialisation canonique, dont la normalisation des nombres ;
- le traitement de `If-Match: *` et des en-têtes mal formés ;
- la politique `Cache-Control`, qui doit tenir compte du retrait du consentement ;
- les solutions techniques pour l’`ETag` ajouté par défaut par Express et pour l’ordre des erreurs face au `ValidationPipe`, décrits dans le [guide d’implémentation](../backend/src/common/cache/cache-implementation.md#protections-et-validation).

### Seuils

- Confirmer si un dépassement correspond à une valeur hors de l’intervalle `valeur_min`–`valeur_max`.
- Préciser les modalités d’application de `actif` lors de l’évaluation des mesures. L’unicité du seuil actif et la conservation de plusieurs seuils inactifs sont validées.

### Alertes

- Confirmer si une alerte peut n’avoir aucun destinataire : `RECEVOIR` l’autorise, alors que le texte initial prévoyait « un ou plusieurs » soignants.
- Harmoniser la représentation d’un nom absent : la liste des alertes renvoie actuellement une chaîne vide dans `nomPatient` et `prenomPatient`, alors que `Patient` renvoie `null`.
- Préciser le contenu de `valeur_seuil`. Les statuts `ACTIVE` et `TRAITEE`, ainsi que la transition sans réactivation, sont définis dans [api.md](api.md).
- **Acquittement individuel : incohérence à résoudre.** L’API décrit actuellement une mise à jour du statut commun de l’alerte. Un acquittement propre à chaque soignant avait aussi été envisagé, mais `statut` appartient à `ALERTE` et `RECEVOIR` n’a aucun attribut. Ce besoin individuel reste à trancher ; aucune solution ni modification du MCD n’est décidée ici.

### Contrats techniques

Contrats documentés : [api.md](api.md) (endpoints, lots, notifications) et [api-review.md](api-review.md) (réponses HTTP, cas à valider). Restent à préciser :

- L’ordre et les garanties entre stockage des mesures, évaluation des seuils et création des alertes.
- Compléter la traduction du modèle en Entities et traitements applicatifs, en vérifiant leur cohérence avec les migrations. Le [registre et le SQL existants](../backend/README.md#enregistrement-des-entités) ne prouvent pas que tous les parcours sont opérationnels.
- Le webhook signé prévu par le sujet : contrat, destinataire et articulation avec le push restent à définir. Aucune livraison n’est implémentée.
