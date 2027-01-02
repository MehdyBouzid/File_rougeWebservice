# Cartographie SOA — Cas 6 : Centre hospitalier « CH Sainte-Victoire »

> **Contexte du cas :** Centre hospitalier fictif de 650 lits répartis sur 2 sites, comprenant notamment des urgences et une maternité, avec 3 000 personnels. Référence : [cas-6-hopital.md](../docs/cas-6-hopital.md).

---

## 1. Hypothèses retenues

Le sujet étant volontairement incomplet, les hypothèses suivantes cadrent la cartographie et le dimensionnement de l’architecture SOA :

### Volumes
- **Activité d’hospitalisation :** taux d’occupation moyen estimé à 85 % (~550 lits occupés sur 650), soit ~32 000 séjours par an et ~90 à 120 mouvements (entrées, transferts, sorties) par jour.
- **Urgences :** 180 à 250 passages par jour, dont 35 à 50 hospitalisations non programmées nécessitant une recherche et réservation de lit en temps réel (pics en soirée et week-end).

### Organisation
- **Répartition sur 2 sites :** un site principal MCO (urgences, maternité, chirurgie, médecine, soins intensifs — ~450 lits) et un site secondaire (médecine gériatrique, soins de suite et consultations — ~200 lits).
- **Acteurs transverses :** la cellule de gestion des lits fonctionne 7 j/7 en journée (avec un relais de garde la nuit), une équipe dédiée arbitre les fusions de doublons d’identité, et le bureau des entrées gère les admissions et la facturation.
- **Équipe SI (DSI) :** l’équipe informatique interne étant restreinte, elle ne peut pas remplacer la GAP et le DPI d’un seul coup ; l’architecture privilégie donc une **encapsulation progressive** de l’existant.

### Contraintes non dites
- **Auditabilité et non-suppression :** tout accès ou modification de données de santé est journalisé (sans exposer de donnée médicale dans les logs techniques) ; aucun dossier patient ni historique de séjour n’est supprimé physiquement (fusion tracée ou annulation logique uniquement).
- **Coexistence de protocoles :** sur un horizon de 2 à 3 ans, le SI doit faire coexister HL7 v2 (existant GAP/DPI/Labo/Imagerie), SOAP/XML (services internes et partenaires structurés) et REST/FHIR (nouveaux échanges et canaux externes).

---

## 2. Capacités métier sur 2 niveaux

Les **7 capacités de niveau 1** ci-dessous décrivent ce que fait le CH Sainte-Victoire indépendamment des applications actuelles.

```text
1. Gérer l’identité et l’admission des patients
   ├── Identifier le patient et qualifier son INS (identitovigilance)
   ├── Détecter, arbitrer et fusionner les doublons d’identité
   ├── Enregistrer une pré-admission en ligne ou une admission sur site
   └── Vérifier la couverture sociale (Assurance Maladie et mutuelle)

2. Gérer les lits et les mouvements d’hospitalisation
   ├── Suivre en temps réel la disponibilité des lits par site, service et type
   ├── Réserver et attribuer un lit (urgences, programmé, maternité)
   ├── Enregistrer les mouvements d’hospitalisation (entrée, transfert, sortie)
   └── Piloter la remise en disponibilité des lits (bionettoyage)

3. Planifier les consultations externes
   ├── Gérer les plannings et créneaux de consultation des praticiens
   ├── Prendre, modifier ou annuler un rendez-vous
   └── Rapprocher le patient du rendez-vous avec son identité hospitalière

4. Conduire la prise en charge clinique
   ├── Consulter et alimenter le dossier médical du patient
   ├── Prescrire les traitements, soins et examens complémentaires
   └── Assurer la continuité clinique entre urgences, maternité et services

5. Réaliser et restituer les examens médico-techniques
   ├── Recevoir et planifier les demandes d’examens (biologie et imagerie)
   ├── Produire et valider les résultats et comptes-rendus
   └── Diffuser les résultats validés et alertes critiques vers les prescripteurs

6. Facturer les séjours et gérer les prises en charge financières
   ├── Demander et suivre les accords de prise en charge auprès des mutuelles
   ├── Valoriser les séjours, actes et consultations
   └── Télétransmettre la facturation (Assurance Maladie et mutuelles) et suivre les rejets

7. Assurer la sécurité, la traçabilité et les notifications transverses
   ├── Authentifier les utilisateurs/partenaires et contrôler les habilitations HDS
   ├── Journaliser les accès aux données de santé (audit réglementaire)
   └── Diffuser les notifications opérationnelles (urgences, résultats critiques, RDV)
```

### Correspondance avec les applications existantes et les irritants du cas

| # | Capacité de niveau 1 | Application(s) existante(s) | Irritants du cas concernés |
| :---: | --- | --- | --- |
| **1** | Gérer l’identité et l’admission des patients | GAP (+ plateforme RDV externe déconnectée) | **Doublons d’identité patient (3 % des dossiers)** avec risque d’erreur médicale ; plateforme de RDV qui ignore l’identité GAP. |
| **2** | Gérer les lits et les mouvements d’hospitalisation | Tableaux blancs dans chaque service + tableur de la cellule des lits (+ saisie différée dans GAP/DPI) | **Aux urgences, nécessité de téléphoner à chaque service** pour trouver un lit disponible ; aucune visibilité consolidée temps réel sur les 650 lits / 2 sites. |
| **3** | Planifier les consultations externes | Plateforme externe de prise de RDV en ligne (+ ressaisie manuelle à la GAP) | **La plateforme externe ne connaît pas l’identité GAP**, créant des ressaisies et alimentant les 3 % de doublons d’identité. |
| **4** | Conduire la prise en charge clinique | DPI (synchronisé avec la GAP par HL7 v2 via le moteur d’interfaces) | **Risque d’erreur médicale lié aux doublons d’identité** ; **coût d’une interface spécifique** sur le moteur d’interfaces à chaque nouvel outil médical. |
| **5** | Réaliser et restituer les examens médico-techniques | Logiciel Laboratoire + logiciel Imagerie (chacun connecté au DPI par une interface spécifique) | **Multiplication d’interfaces spécifiques point-à-point** sur le moteur d’interfaces ; couplage fort empêchant d’intégrer facilement de nouvelles spécialités. |
| **6** | Facturer les séjours et gérer les prises en charge financières | GAP (module facturation) + échanges papier/fax avec les mutuelles | **Demandes de prise en charge mutuelles par fax** (délais longs, traitement manuel, absence de traçabilité). |
| **7** | Assurer la sécurité, la traçabilité et les notifications transverses | Moteur d’interfaces HL7 v2 (routage technique) + gestion dispersée par application | **Coût élevé de raccordement des applications** ; exigences HDS, disponibilité 24 h/24 et adoption progressive de HL7/FHIR. |

---

## 3. Services candidats

| Service | Type (métier / tâche / utilitaire) | Capacité servie | Source de vérité de… | Consommateurs | Application encapsulée |
| --- | --- | --- | --- | --- | --- |
| **`ServiceIdentitePatient`** | Métier | 1 — Identité et admission | Référentiel maître d’identité patient (IPP, INS qualifié, liens de fusion) | `ServiceAdmission`, DPI, Plateforme RDV, Urgences, `ServiceResultatsExamens`, futurs portails | GAP (module identité) + référentiel maître d’identitovigilance |
| **`ServiceGestionLits`** | Métier | 2 — Lits et mouvements | Référentiel des 650 lits (capacité par site/service, statut temps réel, réservations actives) | Urgences, Cellule de gestion des lits, Maternité, Services de soins, `ServiceAdmission` | Nouveau service natif (remplace tableaux blancs et tableur) |
| **`ServiceMouvementsHospitaliers`** | Métier | 2 — Lits et mouvements | Historique officiel des séjours et mouvements (entrées, transferts, sorties) | `ServiceAdmission`, DPI, Facturation, Cellule de gestion des lits | GAP (module mouvements) |
| **`ServiceRendezVous`** | Métier | 3 — Consultations externes | Plannings de consultation et rendez-vous confirmés | Plateforme RDV externe, Secrétariats médicaux, DPI, futur portail patient | Plateforme externe de prise de RDV (façade / adaptateur) |
| **`ServiceDossierClinique`** | Métier | 4 — Prise en charge clinique | Dossier médical, prescriptions et comptes-rendus cliniques | Praticiens (DPI), Urgences, Maternité, `ServiceParcoursExamen`, futures applis médicales | DPI (exposé via façade standardisée HL7/FHIR) |
| **`ServiceResultatsExamens`** | Métier | 5 — Examens médico-techniques | Résultats et comptes-rendus validés de biologie et d’imagerie | DPI, Urgences, Maternité, `ServiceParcoursExamen`, futures applis spécialisées | Logiciel Laboratoire + logiciel Imagerie (contrat unifié) |
| **`ServicePriseEnChargeMutuelle`** | Métier | 6 — Facturation et prises en charge | Demandes/accords de prise en charge AMC et dossiers de facturation séjour | `ServiceAdmission`, Bureau des entrées, Facturation, Mutuelles partenaires | GAP (module facturation) + dématérialisation échanges mutuelles |
| **`ServiceAdmission`** | Tâche (processus) | 1, 2 et 6 — Parcours d’admission | Aucune donnée de référence propre (état d’avancement du dossier d’admission uniquement) | Portail de pré-admission en ligne, Bureau des entrées, Accueil urgences, Maternité | Aucune (orchestre Identité, Prise en charge, Lits et Mouvements) |
| **`ServiceParcoursExamen`** | Tâche (processus) | 4 et 5 — Boucle prescription/résultat | Aucune donnée de référence propre (état du suivi de la demande d’examen) | DPI, Urgences, Maternité | Aucune (orchestre Dossier clinique, Résultats examens et Notification) |
| **`ServiceSecuriteAudit`** | Utilitaire | 7 — Sécurité et traçabilité | Journaux d’audit réglementaires HDS et contexte d’habilitations | Tous les services SOA, API Gateway / ESB, RSSI | Annuaire interne (AD/LDAP) + coffre de logs HDS |
| **`ServiceNotification`** | Utilitaire | 7 — Notifications transverses | Statuts d’envoi et de remise des notifications | `ServiceGestionLits`, `ServiceParcoursExamen`, `ServiceRendezVous`, `ServicePriseEnChargeMutuelle` | Passerelles SMS, push interne et MSSanté |

### Vérification qualité des services retenus
- **Sens pour un consommateur inconnu :** chaque service expose un concept métier stable du domaine hospitalier (identité patient, disponibilité des lits, résultats d’examens, prise en charge mutuelle) utilisable demain par une nouvelle application de télésuivi, un portail patient ou un logiciel de spécialité sans connaître le fonctionnement interne de la GAP ou du DPI.
- **Source de vérité unique :** chaque donnée de référence appartient à **un seul** service métier (ex. `ServiceIdentitePatient` pour l’IPP/INS, `ServiceGestionLits` pour l’état temps réel d’un lit, `ServiceResultatsExamens` pour les résultats validés) ; les services de tâche (`ServiceAdmission`, `ServiceParcoursExamen`) n’en dupliquent aucune.
- **Opérations orientées métier (et non CRUD technique) :** les opérations expriment des actes métier complets, par exemple `QualifierIdentitePatient`, `FusionnerDoublonsPatient`, `ConsulterLitsDisponibles`, `ReserverLit`, `EnregistrerTransfert`, `DemanderPriseEnCharge`, `PublierResultatExamen` — jamais `UpdateTablePatient` ou `InsertRowLit`.

---

## 4. Services écartés et granularité

### Services envisagés puis écartés

1. **`ServiceValidationFormatINS` *(écarté — trop fin)***
   - **Raison :** service purement technique et trop granulaire qui ne porte aucune donnée propre et n’a pas d’autonomie métier. L’appeler sur le réseau à chaque admission ou consultation alourdirait la latence d’un SI 24 h/24. La validation et la qualification INS font partie intégrante de `ServiceIdentitePatient`.

2. **`ServicePatientComplet` *(écarté — trop gros)***
   - **Raison :** regrouper dans un même service l’identité administrative, le dossier clinique, les mouvements de lits, les résultats d’examens et la facturation recréerait un monolithe déguisé. Toute évolution fiscale/mutuelle imposerait de redéployer des fonctions cliniques critiques 24 h/24, et aucun propriétaire métier unique ne pourrait en assumer la gouvernance.

3. **`ServiceTableauBordUrgences` *(écarté — aligné sur un écran)***
   - **Raison :** service conçu uniquement pour alimenter l’écran d’accueil des urgences (agrégat spécifique d’identité, de lits et de résultats labo). Il serait inutilisable par la maternité, la cellule des lits ou le portail de pré-admission, et casserait à chaque refonte ergonomique. L’interface des urgences doit composer les services métier stables (`ServiceGestionLits`, `ServiceIdentitePatient`, `ServiceResultatsExamens`).

4. **`ServiceSynchronisationGAPVersDPI` *(écarté — partage de données / couplage technique)***
   - **Raison :** encapsuler une simple recopie de tables entre la GAP et le DPI reproduit l’irritant actuel (interfaces point-à-point rigides et copie multiple de la donnée patient) sans établir de source de vérité unique. Il est remplacé par `ServiceIdentitePatient` et `ServiceMouvementsHospitaliers` consommés via des contrats standards.

### Justification de la granularité retenue

La granularité retenue suit un découpage en **7 services métier**, **2 services de tâche** et **2 services utilitaires**, guidé par trois principes adaptés aux contraintes du CH Sainte-Victoire. Premièrement, chaque service métier coïncide avec **une unique source de vérité** et un propriétaire organisationnel identifiable (DIM/CIV pour l’identité, cellule des lits pour la capacité litière, direction financière pour la facturation, direction médicale pour le clinique), ce qui supprime les doublons sans créer de couplage entre bases de données. Deuxièmement, cette maille sépare les **exigences de disponibilité et de rythme d’évolution** : le cœur temps réel 24 h/24 (`ServiceGestionLits`, `ServiceIdentitePatient`, `ServiceResultatsExamens`) est isolé des flux administratifs et réglementaires plus évolutifs (`ServicePriseEnChargeMutuelle`, `ServiceRendezVous`). Troisièmement, l’extraction des orchestrations multi-étapes dans deux services de tâche (`ServiceAdmission`, `ServiceParcoursExamen`) évite que les services métier ne se connaissent entre eux tout en limitant le nombre d’appels réseau côté consommateurs. Enfin, chaque service reste suffisamment gros pour porter des opérations métier complètes (et non du CRUD) mais assez fin pour encapsuler puis remplacer progressivement les applications existantes une par une sans arrêt de l’hôpital.

---

## 5. Choix du service à prototyper en S14

### Service retenu : `ServiceGestionLits`

Conformément à la piste du cas 6, le service retenu pour le prototype SOAP en S14 est **`ServiceGestionLits`**. Il répond directement à un irritant quotidien critique (les urgences qui doivent téléphoner à chaque service pour trouver un lit disponible sur 2 sites et 650 lits), dispose d’une frontière métier très claire, ne dépend pas d’une refonte préalable de la GAP/DPI, et expose des opérations métier transactionnelles bien adaptées à un contrat WSDL/XSD strict.

### Opérations du contrat SOAP

#### 1. `ConsulterLitsDisponibles`
Recherche les lits actuellement libres selon des critères optionnels de site, de service et de typologie de lit.

- **Entrées (`ConsulterLitsDisponiblesRequest`) :**
  - `site` *(optionnel, enum : `SITE_NORD` | `SITE_SUD`)*
  - `serviceCode` *(optionnel, string, ex. `MED_INTERNE`, `CHIRURGIE`, `MATERNITE`, `REANIMATION`)*
  - `typeLit` *(optionnel, enum : `STANDARD` | `SOINS_INTENSIFS` | `PEDIATRIE` | `ISOLEMENT`)*
- **Sorties (`ConsulterLitsDisponiblesResponse`) :**
  - `horodatageConsultation` *(xs:dateTime UTC)*
  - `nombreTotalDisponibles` *(xs:int)*
  - `lits` *(liste de `LitDisponible` : `idLit`, `site`, `serviceCode`, `chambre`, `typeLit`, `statut`, `disponibleDepuis`)*
- **Fautes SOAP :**
  - `ServiceHospitalierInconnuFault` : `site` ou `serviceCode` non reconnu dans le référentiel de l’établissement.
  - `CritereRechercheInvalideFault` : combinaison ou format de critère invalide.

#### 2. `ReserverLit`
Pose une réservation temporaire exclusive sur un lit disponible pour un patient identifié, afin d’éviter la double attribution entre les urgences et la cellule des lits.

- **Entrées (`ReserverLitRequest`) :**
  - `idLit` *(xs:string, obligatoire)*
  - `ippPatient` *(xs:string, obligatoire — Identifiant Permanent Patient qualifié)*
  - `serviceDemandeur` *(xs:string, obligatoire, ex. `URGENCES`, `CELLULE_LITS`)*
  - `identifiantDemandeur` *(xs:string, obligatoire — matricule ou RPPS du soignant)*
  - `motif` *(xs:string, obligatoire)*
  - `dureeValiditeMinutes` *(xs:int, obligatoire — compris entre 15 et 180 minutes)*
- **Sorties (`ReserverLitResponse`) :**
  - `idReservation` *(xs:string)*
  - `idLit` *(xs:string)*
  - `ippPatient` *(xs:string)*
  - `statutLit` *(enum : `RESERVE`)*
  - `dateReservation` *(xs:dateTime UTC)*
  - `expireLe` *(xs:dateTime UTC)*
- **Fautes SOAP :**
  - `LitInexistantFault` : aucun lit ne correspond à `idLit`.
  - `LitIndisponibleFault` : le lit est déjà `OCCUPE`, `RESERVE` ou en `BIONETTOYAGE` (conflit d’accès concurrentiel).
  - `PatientInconnuFault` : `ippPatient` manquant, mal formé ou inconnu.
  - `DureeReservationInvalideFault` : `dureeValiditeMinutes` hors intervalle autorisé `[15 ; 180]`.

#### 3. `LibererLit`
Annule une réservation active ou libère un lit après sortie/transfert d’un patient, avec passage optionnel par le statut `BIONETTOYAGE`.

- **Entrées (`LibererLitRequest`) :**
  - `idLit` *(xs:string, obligatoire)*
  - `motifLiberation` *(enum obligatoire : `ANNULATION_RESERVATION` | `SORTIE_PATIENT` | `TRANSFERT`)*
  - `identifiantOperateur` *(xs:string, obligatoire)*
  - `bionettoyageRequis` *(xs:boolean, obligatoire)*
- **Sorties (`LibererLitResponse`) :**
  - `idLit` *(xs:string)*
  - `nouveauStatut` *(enum : `LIBRE` | `BIONETTOYAGE`)*
  - `horodatageLiberation` *(xs:dateTime UTC)*
- **Fautes SOAP :**
  - `LitInexistantFault` : aucun lit ne correspond à `idLit`.
  - `TransitionStatutInvalideFault` : le lit est déjà `LIBRE` ou le motif de libération est incohérent avec son statut actuel.