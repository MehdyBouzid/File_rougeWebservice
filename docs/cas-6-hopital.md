# Cas 6 - Centre hospitalier « CH Sainte-Victoire »

*Organisation fictive. SI = système d'information.*

**Contexte.** Hôpital de 650 lits, 2 sites, urgences, maternité, 3 000 personnels.

**Processus principaux**
1. Admission (identification du patient, couverture sociale), pré-admission en ligne pour les hospitalisations programmées.
2. Gestion des lits et des mouvements (entrée, transfert, sortie).
3. Dossier patient, prescriptions, résultats de laboratoire et d'imagerie.
4. Facturation à l'Assurance Maladie et aux mutuelles.
5. Prise de rendez-vous de consultation.

**Applications existantes**
- *Gestion administrative des patients* (GAP) : identité, admissions, facturation.
- *Dossier patient informatisé* (DPI) : éditeur différent de la GAP, synchronisé par messages HL7 v2 (Health Level 7) via un moteur d'interfaces.
- *Laboratoire* et *imagerie* : deux logiciels, chacun connecté au DPI par une interface spécifique.
- *Gestion des lits* : tableau blanc dans chaque service + tableur de la cellule de gestion des lits.
- *Prise de rendez-vous en ligne* : plateforme externe, qui ne connaît pas l'identité GAP du patient.

**Irritants**
- Des doublons d'identité patient (3 % des dossiers), avec un risque d'erreur médicale.
- Aux urgences, il faut téléphoner à chaque service pour trouver un lit disponible.
- Chaque nouvelle application médicale coûte une interface spécifique au moteur d'interfaces.
- Les mutuelles demandent les prises en charge par fax.

**Contraintes** : données de santé (HDS, Hébergeur de Données de Santé) ; identitovigilance obligatoire (INS, Identifiant National de Santé) ; disponibilité 24 h / 24 ; les standards HL7 et FHIR (Fast Healthcare Interoperability Resources) sont attendus pour les nouveaux échanges.

**Piste de service SOAP (Simple Object Access Protocol)** : un service de disponibilité des lits consommé par les urgences et la cellule de gestion des lits (`ConsulterLitsDisponibles`, `ReserverLit`).
