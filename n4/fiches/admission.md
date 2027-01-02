# Fiche de service — `ServiceAdmission`

- **Type :** tâche (processus)
- **Capacité métier servie :** gérer l’identité et l’admission des patients, gérer les lits et les mouvements d’hospitalisation, facturer les séjours
- **Propriétaire (métier et technique) :** responsable du bureau des entrées (Direction des affaires financières et clientèles) ; responsable de l’équipe intégration et services de la DSI
- **Consommateurs connus :** portail de pré-admission en ligne, bureau des entrées, accueil des urgences, maternité
- **Opérations :**
  - `DemarrerPreAdmission` : identité du patient, date d’hospitalisation programmée, `serviceCible`, justificatifs de couverture sociale/mutuelle → `idDossierAdmission`, statut (`EN_ATTENTE_VALIDATION` ou `VALIDE`) ; fautes `IdentiteInvalideFault`, `ServiceHospitalierInconnuFault`
  - `AdmettrePatientUrgence` : `ippPatient` (ou traits provisoires d’urgence), `site`, `serviceCible`, `typeLit`, `identifiantOperateur` → `idSejour`, `idReservationLit`, statut `ADMIS` ; fautes `PatientInconnuFault`, `AucunLitDisponibleFault`, `OperateurNonHabiliteFault`
  - `ConsulterStatutAdmission` : `idDossierAdmission` → statut global (`IDENTITE_OK`, `PEC_EN_ATTENTE`, `LIT_RESERVE`, `ADMIS`), `ippPatient`, `idReservationLit`, `idSejour` ; faute `DossierAdmissionInconnuFault`
- **Données maîtrisées :** aucune donnée de référence métier propre (conserve uniquement l’état d’avancement technique de l’instance d’admission ; l’identité appartient à `ServiceIdentitePatient`, les lits à `ServiceGestionLits`, les mouvements à `ServiceMouvementsHospitaliers` et les accords mutuelles à `ServicePriseEnChargeMutuelle`)
- **Dépendances :** `ServiceIdentitePatient`, `ServiceGestionLits`, `ServiceMouvementsHospitaliers`, `ServicePriseEnChargeMutuelle`, `ServiceNotification`, `ServiceSecuriteAudit`
- **Contrat :** API REST décrite en OpenAPI 3.1 (`/v1/admissions`, structures alignées sur FHIR `Encounter` et `Coverage`) exposée derrière l’API Gateway ; rétrocompatibilité sur les évolutions mineures, versioning majeur `/v2/` avec maintien de l’ancienne version 12 mois
- **Niveau de service (SLA) :** disponibilité **99,9 % 24 h/24, 7 j/7** (continuité des admissions urgences et maternité) ; réponse **< 2 s pour 95 % des appels** (les demandes de prise en charge mutuelle asynchrones passent en statut `PEC_EN_ATTENTE` sans jamais bloquer une admission urgente) ; environ 120 à 180 admissions et pré-admissions par jour, pic de 35 appels par heure entre 8 h et 11 h et en soirée aux urgences
- **Sécurité :** authentification OAuth 2.0 / OIDC via l’API Gateway avec scopes séparés (`patient:preadmission` pour le portail externe, `agent:admission` pour le bureau des entrées et les urgences) ; un patient ne consulte que son propre dossier de pré-admission ; hébergement certifié **HDS** ; journal d’audit corrélé sur l’ensemble de la chaîne d’appels
- **Cycle de vie :** candidat, mise en production prévue à l’étape 3 de la trajectoire (après ouverture de `ServiceIdentitePatient`, `ServiceGestionLits` et `ServicePriseEnChargeMutuelle`) ; revue du contrat tous les 6 mois
