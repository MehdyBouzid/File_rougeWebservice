# Architecture logique SOA — CH Sainte-Victoire

Cette architecture logique couvre l’ensemble des **11 services** identifiés dans [cartographie.md](cartographie.md) pour le **Centre hospitalier « CH Sainte-Victoire »** (650 lits, 2 sites, urgences, maternité, 3 000 personnels).

---

## 1. Diagramme d’architecture logique

```mermaid
flowchart LR
    subgraph Z_CONS["Consommateurs"]
        C_SOINS["Urgences, maternité et soins"]
        C_BDE["Cellule lits et bureau des entrées"]
        C_PRAT["Praticiens et secrétariats"]
        C_EXT["Portail patients, RDV et mutuelles"]
    end

    GW["API Gateway"]

    subgraph Z_TACHE["Couche Processus / Tâche"]
        S_ADM["ServiceAdmission"]
        S_EXAM["ServiceParcoursExamen"]
    end

    subgraph Z_METIER["Couche Métier"]
        S_LITS["ServiceGestionLits"]
        S_MVT["ServiceMouvementsHospitaliers"]
        S_PEC["ServicePriseEnChargeMutuelle"]
        S_ID["ServiceIdentitePatient"]
        S_RDV["ServiceRendezVous"]
        S_DPI["ServiceDossierClinique"]
        S_RES["ServiceResultatsExamens"]
    end

    subgraph Z_UTIL["Couche Utilitaire"]
        S_SEC["ServiceSecuriteAudit"]
        S_NOTIF["ServiceNotification"]
    end

    subgraph Z_LEGACY["Applications existantes"]
        A_GAP[("GAP")]
        A_RDV[("Plateforme RDV")]
        A_DPI[("DPI")]
        A_LABO[("Laboratoire")]
        A_IMG[("Imagerie")]
        A_ANN[("Annuaire / Logs HDS")]
        A_MSG[("Passerelles SMS / Push")]
    end

    %% 0-3 : Consommateurs -> API Gateway
    C_SOINS --> GW
    C_BDE --> GW
    C_PRAT --> GW
    C_EXT --> GW

    %% 4-8 : API Gateway -> Services
    GW --> S_LITS
    GW --> S_ADM
    GW --> S_EXAM
    GW --> S_RDV
    GW --> S_SEC

    %% 9-17 : Orchestrations depuis la couche Tâche
    S_ADM --> S_LITS
    S_ADM --> S_MVT
    S_ADM --> S_PEC
    S_ADM --> S_ID
    S_ADM --> S_NOTIF

    S_EXAM --> S_ID
    S_EXAM --> S_DPI
    S_EXAM --> S_RES
    S_EXAM --> S_NOTIF

    %% 18-26 : Encapsulation des applications existantes (flèches pointillées)
    S_MVT -.->|"encapsule"| A_GAP
    S_PEC -.->|"encapsule"| A_GAP
    S_ID -.->|"encapsule"| A_GAP
    S_RDV -.->|"encapsule"| A_RDV
    S_DPI -.->|"encapsule"| A_DPI
    S_RES -.->|"encapsule"| A_LABO
    S_RES -.->|"encapsule"| A_IMG
    S_SEC -.->|"encapsule"| A_ANN
    S_NOTIF -.->|"encapsule"| A_MSG

    linkStyle default stroke:#38bdf8,stroke-width:2px
    linkStyle 18,19,20,21,22,23,24,25,26 stroke:#f59e0b,stroke-width:2px,stroke-dasharray:6 4
```

### Choix de médiation : API Gateway (sans ESB central)
Une **API Gateway** unique est placée en entrée des consommateurs (internes et externes) pour authentifier les appelants via `ServiceSecuriteAudit`, contrôler les habilitations HDS, journaliser les accès et router les versions de contrats **sans y placer aucune règle métier**. Un **ESB central** est volontairement écarté : il recréerait un point de couplage lourd similaire au moteur d’interfaces existant, alors que l’orchestration reste localisée dans les deux services de tâche (`ServiceAdmission` et `ServiceParcoursExamen`).

*(Remarque : les tableaux blancs des services et le tableur de la cellule des lits n’apparaissent pas en tant qu’applications encapsulées car ils sont remplacés directement par le service natif `ServiceGestionLits`.)*

---

## 2. Les deux flux principaux décrits pas à pas

### Flux 1 : Admission aux urgences et réservation d’un lit
1. L’accueil ou le médecin des **Urgences** appelle `AdmettrePatientUrgence` sur `ServiceAdmission` via l’**API Gateway** (identité du patient, site, service cible, type de lit souhaité, matricule/RPPS de l’opérateur).
2. L’**API Gateway** valide l’authentification et les droits de l’opérateur auprès de `ServiceSecuriteAudit` et enregistre la trace d’audit HDS.
3. `ServiceAdmission` interroge `ServiceIdentitePatient` (`RechercherPatient` / `QualifierIdentitePatient`) pour récupérer ou créer un `ippPatient` unique (évitant tout doublon d’identité).
4. `ServiceAdmission` appelle `ServiceGestionLits` : d’abord `ConsulterLitsDisponibles` (filtré sur le site, le service et le type de lit), puis `ReserverLit` (`idLit`, `ippPatient`, `URGENCES`, `dureeValiditeMinutes`) afin de bloquer le lit de façon exclusive.
5. `ServiceAdmission` déclenche en parallèle l’enregistrement administratif de l’entrée auprès de `ServiceMouvementsHospitaliers` (qui met à jour la GAP encapsulée) et l’ouverture du dossier de couverture auprès de `ServicePriseEnChargeMutuelle` (sans bloquer l’hospitalisation urgente si la réponse mutuelle est asynchrone).
6. `ServiceAdmission` appelle `ServiceNotification` pour prévenir le cadre du service receveur et la cellule de gestion des lits de l’arrivée imminente du patient (avec `idReservation` et `idLit`, sans donnée médicale libre dans les notifications).

### Flux 2 : Prescription et restitution d’un examen de laboratoire ou d’imagerie
1. Un praticien du **DPI** ou des **Urgences** déclenche une demande d’examen auprès de `ServiceParcoursExamen` via l’**API Gateway** (`ippPatient`, identifiant prescripteur, type d’examen biologie ou imagerie, degré d’urgence).
2. `ServiceParcoursExamen` vérifie la validité de l’identité patient auprès de `ServiceIdentitePatient` (afin de garantir que le résultat ne sera pas rattaché à un doublon).
3. `ServiceParcoursExamen` enregistre la prescription dans `ServiceDossierClinique` (encapsulant le DPI) et transmet la demande normalisée à `ServiceResultatsExamens`, qui route vers le logiciel de **Laboratoire** ou d’**Imagerie** encapsulé.
4. Une fois l’examen validé par le biologiste ou le radiologue, `ServiceResultatsExamens` publie le compte-rendu dans un format standardisé unique ; `ServiceParcoursExamen` le rattache au dossier patient via `ServiceDossierClinique`.
5. Si le résultat comporte une alerte critique (ou en urgence), `ServiceParcoursExamen` sollicite `ServiceNotification` pour alerter immédiatement le praticien prescripteur.

---

## 3. Analyse de dépendances

- **Service le plus central : `ServiceIdentitePatient`.** Il est consommé par `ServiceAdmission`, `ServiceParcoursExamen`, `ServiceGestionLits`, `ServiceRendezVous`, le DPI (`ServiceDossierClinique`), `ServiceResultatsExamens` et les urgences.
  - **Ce qui s’arrête s’il tombe :** plus aucune qualification INS, plus de création ou rapprochement d’identité pour la plateforme de RDV externe, blocage des admissions complètes (`ServiceAdmission`) et impossibilité de vérifier un nouvel IPP lors d’une réservation nominative de lit.
  - **Ce qui continue / mode dégradé prévu :** la consultation clinique de patients déjà hospitalisés dans le DPI, la consultation des lits libres par service (`ConsulterLitsDisponibles`) et les examens déjà en cours peuvent continuer. Un mode dégradé 24 h/24 repose sur un réplica de lecture de l’identité côté `ServiceIdentitePatient` et l’ouverture d’identités provisoires d’urgence réconciliées par l’équipe d’identitovigilance dès la reprise.
- **Second point de fragilité (couplage hérité de la GAP) :** `ServiceIdentitePatient`, `ServiceMouvementsHospitaliers` et `ServicePriseEnChargeMutuelle` encapsulent tous trois la **GAP**. Une indisponibilité de la GAP les affecte donc simultanément tant que la persistance de l’identité et des mouvements n’a pas été extraite hors de la GAP.

---

## 4. Trajectoire d’encapsulation puis de remplacement

1. **Étape 1 — Identité unique et fin des nouveaux doublons :** encapsuler le module identité de la **GAP** derrière `ServiceIdentitePatient` (avec qualification INS) et raccorder la **plateforme externe de RDV** via `ServiceRendezVous` + **API Gateway** (`ServiceSecuriteAudit`). Les créations d’identité hors service sont coupées : l’irritant des 3 % de doublons cesse de croître.
2. **Étape 2 — Visibilité temps réel des 650 lits (premier gain terrain visible) :** mettre en production le service natif **`ServiceGestionLits`** (en remplacement direct des tableaux blancs et du tableur) et encapsuler les mouvements de la GAP derrière `ServiceMouvementsHospitaliers`. Les urgences consultent et réservent les lits sans téléphoner à chaque service.
3. **Étape 3 — Dématérialisation mutuelles et parcours d’admission :** encapsuler le module facturation de la **GAP** derrière `ServicePriseEnChargeMutuelle` et ouvrir `ServiceAdmission` + `ServiceNotification` pour remplacer progressivement les demandes par fax auprès des mutuelles et unifier la pré-admission en ligne.
4. **Étape 4 — Fin des interfaces point-à-point cliniques :** encapsuler **Laboratoire** et **Imagerie** derrière le contrat unifié `ServiceResultatsExamens`, puis le **DPI** derrière `ServiceDossierClinique` et `ServiceParcoursExamen`. Toute nouvelle application médicale se branche sur les contrats standards (HL7/FHIR) au lieu de payer une nouvelle interface spécifique au moteur d’interfaces.
5. **Étape 5 — Remplacement progressif des socles existants (horizon 2 à 5 ans) :** extraire la base d’identité et de mouvements hors de la **GAP** pour la décommissionner module par module, puis faire évoluer ou remplacer les logiciels de **Laboratoire**, d’**Imagerie** ou le **DPI** derrière leurs contrats de services stables, sans impacter les consommateurs.
