# Conception — Veillo, télésuivi de patients

## 1. Présentation de l’architecture

Veillo simule le télésuivi hospitalier de patients à domicile. Les données sont fictives ; le simulateur transmettra les mesures à l’API NestJS/TypeScript, qui les stockera dans PostgreSQL et gérera seuils, alertes et accès autorisés.

Ce document décrit le modèle et les décisions, pas un backend métier terminé. Le [README](../README.md) présente l’état réel et les commandes. Une application mobile externe pourra appeler l’API ; **aucun frontend n’est à développer par l’équipe.**

## 2. Responsabilités des composants

- **Simulateur IoT :** simuler des montres connectées, produire des mesures fictives et les transmettre par lots toutes les minutes. Il n’accédera pas directement à la base. Sa technologie et son organisation interne restent à définir.
- **API REST NestJS/TypeScript :** recevoir et valider les données, appliquer les règles métier et la sécurité, gérer la persistance et exposer les opérations HTTP.
- **PostgreSQL :** conserver patients, soignants, mesures, seuils, alertes et consentements. L’[architecture backend](../backend/architecture-backend.md#composants-communs-et-persistance) explique le lien entre le modèle, les Entities et les migrations.
- **Application mobile externe :** appeler l’API en tant que client, sans faire partie des composants développés par l’équipe.

## 3. Échanges prévus

Le simulateur et le client mobile communiqueront avec l’API en **HTTP/JSON**. Le simulateur enverra les lots ; le client mobile utilisera les opérations de consultation et de gestion selon ses droits.

`Simulateur → HTTP/JSON → API → PostgreSQL`.

L’accès PostgreSQL reste interne au backend.

La documentation API est répartie entre deux documents :

- [api.md](api.md) : vue d’ensemble des opérations et des parcours.
- [api-review.md](api-review.md) : justification des réponses HTTP et points à valider.

Les [guides par ressource](../openapi/architecture-api.md#se-repérer) expliquent les JSON et les particularités métier. Les YAML sources restent la référence contractuelle.

Les requêtes Bruno du TP1 explorent httpbin et HAPI FHIR. Elles ne constituent pas le contrat de Veillo et n’imposent pas FHIR comme format métier.

## 4. Modélisation des données

Le MCD, réalisé avec Mocodo, comporte **6 entités et 8 associations**. Aucune association ne possède d’attribut.

- [MCD : entités et associations métier](images/Modele%20Conceptuel%20de%20Donn%C3%A9e%20MCD-veillo.png).
- [MLD : tables et relations](images/Sch%C3%A9ma%20relationnel%20MLD%20%E2%80%94%20Veillo.png).
- [MPD : colonnes et types PostgreSQL](images/Sch%C3%A9ma%20MPD%20relationnel%20Veillo.png).

**Précision des types temporels du MPD :** `MESURE.horodatage` et `ALERTE.horodatage` utilisent `TIMESTAMP WITH TIME ZONE` (instants). `CONSENTEMENT.date_debut` et `date_fin` utilisent `TIMESTAMP WITHOUT TIME ZONE`, avec la convention UTC du projet. `PATIENT.date_naissance` reste de type `DATE`. Ces précisions explicitent les migrations et Entities existantes, sans changer les colonnes ni les relations.

Ces modèles décrivent la conception. L’existence des tables sur un poste se vérifie dans PostgreSQL et dans l’historique des migrations.

### Relations entre les données

Une clé étrangère garantit qu’une référence cible une ligne existante. Dans le MPD, Consentement référence Patient et Soignant.

Une table de jointure représente une relation plusieurs-à-plusieurs. `SUIVRE` relie ainsi les patients à leurs soignants, sans devenir automatiquement une ressource HTTP.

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

Ce code permet de reproduire le MCD dans Mocodo.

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

- **Mesures :** recevoir les lots du simulateur et associer chaque mesure au patient concerné. Une mesure regroupe fréquence cardiaque, SpO₂, nombre de pas et horodatage.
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

Zéro est accepté pour chaque mesure ; il ne signifie pas une donnée absente. Les maxima `32767` et `2147483647` sont des capacités PostgreSQL. La non-négativité et la borne SpO₂ à `100` reprennent les validations et contraintes SQL existantes, sans ajouter de règle médicale.

Le lot exige `patientId` et `batchId` sous forme de chaînes non vides, ainsi qu’un tableau `measurements` non vide. `batchId` est limité à 255 caractères (`VARCHAR(255)`), sans format UUID imposé. Les propriétés inconnues sont refusées dans le lot et dans chaque relevé. Aucun nettoyage automatique des chaînes n’est ajouté.

**Justification :** aligner les échanges sur les DTO et le stockage existants évite qu’un lot déclaré conforme soit rejeté pour une contrainte non documentée. Les routes et l’atomicité du lot sont conservées.

### Représentation des patients

La liste et le détail utilisent un seul DTO de sortie `Patient`, contenant uniquement `patientId`, `nom`, `prenom` et `dateNaissance`. La date de naissance aide le soignant à identifier le patient et à contextualiser son suivi.

Cette représentation commune simplifie l’implémentation et limite les données exposées aux informations nécessaires. Le backend construit explicitement le DTO ; il ne renvoie ni l’Entity ni ses relations. La liste suit la [pagination des collections](#pagination-des-collections).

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

**Justification :** l’identité minimale permet au patient d’identifier la personne concernée avant de retirer son consentement. Cette représentation imbriquée n’expose pas le profil complet du soignant : ni e-mail, ni spécialité, ni autres relations, et aucun endpoint Soignant n’est ajouté.

Les dates sont des chaînes ISO 8601 UTC (format `date-time`) ou `null`. Les colonnes `TIMESTAMP WITHOUT TIME ZONE` existantes suivent la convention UTC, sans modification du MPD.

- **État calculé :** `ACTIF` si `dateDebut` est renseignée et atteinte, et si `dateFin` est absente ou strictement future ; `INACTIF` sinon. À l’instant exact de fin, le consentement est inactif. Aucune colonne `etat` n’est ajoutée.
- **Retrait :** conserver la ligne et enregistrer l’instant courant UTC dans `dateFin`, puis répondre `204` sans corps. Une fin future est ramenée à maintenant ; une fin déjà passée ou égale à maintenant n’est pas modifiée, même lors d’un nouvel appel. Le verrou transactionnel préserve cette date face aux retraits concurrents.
- **Retrait et écritures du soignant :** la création ou la modification d’un seuil et l’acquittement d’une alerte verrouillent les consentements actifs candidats du couple, dans leur transaction. Leur validité est réévaluée après l’attente du verrou ; un consentement retiré ou expiré ne permet plus l’écriture (`404` si aucun autre n’est actif). Si l’écriture a déjà acquis ses verrous, le retrait attend sa fin. Plusieurs consentements actifs sont admis et un seul encore valide suffit à fonder l’accès. Les lectures n’ont pas besoin de ce verrou.
- **Lectures Patients :** `GET /patients` et `GET /patients/{patientId}` exigent à la fois le suivi et un consentement actif pour ce même couple patient–soignant. Le filtre précède pagination et comptage ; un détail inaccessible donne `404`.

**Justification :** une règle temporelle commune évite un état stocké qui pourrait devenir obsolète. La conservation de la date de fin rend le retrait répétable sans effacer sa trace. `INACTIF` ne distingue pas expiration, retrait et début non atteint : le modèle ne les sépare pas.

### Seuils : accès et historique

- **Liste :** `{ "items": [...] }`, sans pagination, avec les seuils actifs et inactifs du patient.
- **Accès :** les quatre opérations exigent le suivi du patient et un consentement `ACTIF` pour le même couple patient–soignant. Sans accès, répondre `404`. Les écritures le vérifient dans leur transaction et verrouillent le consentement (voir [Retrait et écritures du soignant](#représentation-des-consentements)).
- **Historique :** plusieurs seuils inactifs du même type sont autorisés pour un patient ; un seul peut être actif, selon l’index unique partiel existant.

**Justification :** une liste simple suffit pour consulter la configuration du patient. La même règle d’accès protège lecture et écriture. Conserver les seuils inactifs préserve l’historique sans modifier le modèle de données.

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

**Justification :** ce format et son [générateur de liens](../backend/src/common/http/pagination.util.ts) existaient déjà pour les mesures et les alertes. Les trois collections restent cohérentes sans réécriture, le client reçoit des liens prêts à suivre et l’offset permet d’atteindre directement une page. En contrepartie, une donnée ajoutée entre deux lectures peut décaler les éléments d’une page à l’autre.

Cette décision ne s’applique pas aux listes des consentements et des seuils.

### Tri des collections paginées

L’ordre est fixe, sans paramètre de tri dans l’API :

| Collection | Ordre |
|---|---|
| Patients | `nom` croissant, puis `prenom` croissant, puis `patientId` croissant. Les noms et prénoms `null` sont placés en dernier. |
| Mesures | `horodatage` décroissant, puis identifiant de la mesure croissant. |
| Alertes | `horodatage` décroissant, puis `alertId` croissant. |

**Justification :** l’ordre alphabétique permet au soignant de parcourir la liste de ses patients. Les mesures et alertes les plus récentes apparaissent en premier, selon le tri déjà implémenté. L’identifiant en dernier critère départage les égalités et garde un ordre stable entre les pages.

Aucun classement personnalisé des accents et des majuscules n’est ajouté : leur ordre dépend de la configuration PostgreSQL.

### Cache HTTP des seuils : décisions retenues

Ces décisions sont retenues dans le contrat. Les routes et la logique métier Seuils sont préparées ; le cache HTTP reste à raccorder avant leur ouverture. Le [contrat du cache](../openapi/cache/cache-contract.md) détaille les échanges.

- **Périmètre :** le `GET` individuel, le `POST` et le `PATCH` d’un seuil renvoient un `ETag`. La liste des seuils n’en a pas pour l’instant.
- **Validateur :** `ETag` fort calculé depuis la représentation, sans colonne de version.
- **Lecture :** `If-None-Match` est accepté sur le `GET` individuel, avec une comparaison faible ; une correspondance donne `304` sans corps.
- **Modification :** `If-Match` est obligatoire sur le `PATCH`, avec une comparaison forte ; son absence donne `428`, une valeur périmée `412`.
- **Ordre des contrôles :** `401 → 403 → 404 → 428 → 412 → 400 ou 409`.
- **Atomicité :** la vérification du seuil et sa modification doivent rester atomiques. La transaction, le verrou `SELECT … FOR UPDATE` et l’index unique partiel sont décrits dans le [guide des seuils](../openapi/thresholds/thresholds-contract.md#requêtes-conditionnelles-etag), avec leur état d’implémentation.

## 7. Sécurité

**Choix retenu : OAuth 2.0 avec des jetons d’accès JWT.** Les scopes seront distincts pour les montres, les patients et les soignants.

Trois notions se complètent :

- **Authentification :** identifier l’appelant.
- **Autorisation :** vérifier ses permissions et ses droits sur les ressources demandées. Un scope précise les actions autorisées, pas les patients concernés.
- **Consentement :** autorisation donnée par un patient à un soignant pour accéder à ses données.

Le backend devra vérifier la signature et la validité des JWT, leurs informations d’autorisation et les droits sur les ressources. Il contrôlera le consentement à chaque accès concerné.

Codes d’accès retenus, selon les exigences du formateur :

- `401` : authentification absente ou invalide.
- `403` : appelant authentifié dont le rôle ou le scope est insuffisant (BFLA). Les clients montre, patient et soignant ont des scopes distincts.
- `404` : objet inexistant ou hors du périmètre autorisé (BOLA), en lecture comme en écriture. Un soignant n’accède qu’à ses patients (`SUIVRE`) et un patient qu’à ses consentements.
- Les collections ne retournent que les objets accessibles, quels que soient les filtres.

Les réponses seront limitées aux données nécessaires. Aucune donnée de santé sensible ne devra figurer dans les logs, y compris dans les messages d’erreur.

Pour le mobile, **Authorization Code avec PKCE reste une option recommandée à étudier**. Fournisseur, flux, noms des scopes et lien OAuth–entités métier restent à valider.

## 8. Décisions restant à clarifier

Les points suivants restent ouverts ; ils ne constituent pas des décisions validées.

### Consentements

- Définir les modalités de renouvellement d’un consentement après son retrait ; plusieurs consentements actifs pour un même couple sont déjà admis.

### Périmètre du contrôle du consentement

La comparaison des contrats fait apparaître les situations suivantes :

- **Contrôle explicite :** `GET /patients`, `GET /patients/{patientId}`, `GET /patients/{patientId}/measurements`, `GET /alerts/{alertId}` et les quatre opérations Seuils vérifient le consentement valide, en plus du suivi et des autorisations.
- **Contrôle non précisé :** la liste des alertes laisse encore ce contrôle ouvert.
- **Consentements du patient connecté :** `GET /patients/me/consents` repose sur son authentification pour retrouver ses propres consentements, sans contrôle d’un consentement accordé à un soignant.
- **Actions du soignant :** le consentement n’est pas explicité pour `PATCH /alerts/{alertId}`. Son application à cette action reste à décider.

Là où il est exigé : absence ou retrait → `404` en accès direct, exclusion d’une collection.

**État du code :** toutes les ressources appliquent la règle de consentement actif validée (`dateDebut` vide → `INACTIF`, instant UTC). Les trois routes Alertes l’exigent déjà, sur la liste comme sur le PATCH : ce choix suit le principe du consentement à chaque accès, mais il reste à valider.

**Écart à arbitrer :** le sujet exige le consentement à chaque accès concerné, mais plusieurs contrats le laissent conditionnel. Le PATCH d’alerte retourne notamment le même détail que le GET protégé. Ces passages ne constituent pas une autorisation d’accès sans consentement ; les contrats restent à harmoniser, sans modifier leurs droits ici.

### Cache HTTP des seuils

Les [décisions retenues](#cache-http-des-seuils--décisions-retenues) sont dans les règles métier. Restent à valider :

- l’algorithme de l’`ETag` et la sérialisation canonique, dont la normalisation des nombres ;
- le traitement de `If-Match: *` et des en-têtes mal formés ;
- la politique `Cache-Control`, qui doit tenir compte du retrait du consentement ;
- les solutions techniques pour l’`ETag` ajouté par défaut par Express et pour l’ordre des erreurs face au `ValidationPipe`, décrits dans le [guide d’implémentation](../backend/src/common/cache/cache-implementation.md#risques-à-traiter-avant-le-raccordement).

### Seuils

- Confirmer si un dépassement correspond à une valeur hors de l’intervalle `valeur_min`–`valeur_max`.
- Préciser les modalités d’application de `actif` lors de l’évaluation des mesures. L’unicité du seuil actif et la conservation de plusieurs seuils inactifs sont validées.

### Alertes

- Confirmer si une alerte peut n’avoir aucun destinataire : `RECEVOIR` l’autorise, alors que le texte initial prévoyait « un ou plusieurs » soignants.
- Harmoniser la représentation d’un nom absent : la liste des alertes renvoie actuellement une chaîne vide dans `nomPatient` et `prenomPatient`, alors que `Patient` renvoie `null`.
- Préciser le contenu de `valeur_seuil`. Les statuts `ACTIVE` et `TRAITEE`, ainsi que la transition sans réactivation, sont définis dans [api.md](api.md).
- **Acquittement individuel : incohérence à résoudre.** L’API décrit actuellement une mise à jour du statut commun de l’alerte. Un acquittement propre à chaque soignant avait aussi été envisagé, mais `statut` appartient à `ALERTE` et `RECEVOIR` n’a aucun attribut. Ce besoin individuel reste à trancher ; aucune solution ni modification du MCD n’est décidée ici.

### Contrats techniques

Les contrats documentés sont regroupés dans [api.md](api.md) (endpoints, lots et notifications) et [api-review.md](api-review.md) (réponses HTTP et cas à valider). Les points suivants restent à préciser :

- Le patient d’un lot est ciblé par `patientId`, selon le [contrat Mesures](../openapi/measurements/measurements-contract.md). L’identification de l’émetteur et son autorisation sur ce patient restent à définir, avec les modalités de sécurité de la section 7. Le MCD ne contient pas d’entité dédiée aux comptes.
- L’ordre et les garanties entre stockage des mesures, évaluation des seuils et création des alertes.
- Compléter la traduction du modèle en Entities et traitements applicatifs, en vérifiant leur cohérence avec les migrations. Le [registre et le SQL existants](../backend/README.md#enregistrement-des-entités) ne prouvent pas que tous les parcours sont opérationnels.
- Le webhook signé prévu par le sujet : contrat, destinataire et articulation avec le push restent à définir. Aucune livraison n’est implémentée.
