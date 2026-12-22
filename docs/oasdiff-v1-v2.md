# API Changelog 0.1.0 vs. 2.0.0

Rapport généré avec `oasdiff breaking openapi/openapi.yaml openapi/openapi-v2.yaml --format markdown`.
La V2 préfixe les URI par `/v2` ; les URI V1 restent sans préfixe dans `openapi.yaml`.

**Rôle d’oasdiff** — comparer deux contrats OpenAPI et détecter les changements qui casseraient un client existant. Ce rapport documente la rupture voulue entre la V1 et la V2.

La CI compare ensuite chaque V2 proposée à la V2 de la branche cible. La décision de versionnement est dans l’[ADR 0001](adr/0001-versioning.md#cadre-du-tp6).

## API Changes

### GET /alerts
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 continue d’appeler `/alerts`. Un client V2 appelle `/v2/alerts`. La rupture est acceptée pour versionner les URI V2 sans modifier celles des clients V1.

### GET /alerts/{alertId}
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 continue d’appeler `/alerts/{alertId}` ; l’équivalent V2 est `/v2/alerts/{alertId}`. La rupture est acceptée pour conserver les chemins V1 installés.

### PATCH /alerts/{alertId}
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 acquitte une alerte sur `/alerts/{alertId}` ; l’équivalent V2 est `/v2/alerts/{alertId}`. La rupture est acceptée pour séparer explicitement les versions sans préfixer les routes V1.

### POST /measurements
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 transmet ses mesures sur `/measurements` ; un client V2 utilise `/v2/measurements`. La rupture est acceptée pour que l’évolution V2 ait ses propres URI sans casser l’URI V1.

### GET /patients
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 liste les patients avec `/patients` ; l’équivalent V2 est `/v2/patients`. La rupture est acceptée pour distinguer les versions et laisser le chemin V1 inchangé.

### GET /patients/me/consents
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 consulte ses consentements sur `/patients/me/consents` ; l’équivalent V2 est `/v2/patients/me/consents`. La rupture est acceptée pour versionner cette route sans imposer `/v1` aux clients existants.

### DELETE /patients/me/consents/{consentId}
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 retire un consentement sur `/patients/me/consents/{consentId}` ; l’équivalent V2 est `/v2/patients/me/consents/{consentId}`. La rupture est acceptée pour isoler l’URI V2 tout en préservant l’URI V1.

### GET /patients/{patientId}
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 consulte un patient sur `/patients/{patientId}` ; l’équivalent V2 est `/v2/patients/{patientId}`. La rupture est acceptée pour versionner la route sans modifier le chemin V1.

### GET /patients/{patientId}/measurements
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 consulte les mesures sur `/patients/{patientId}/measurements` ; l’équivalent V2 est `/v2/patients/{patientId}/measurements`. La rupture est acceptée pour isoler les appels V2 des clients V1.

### GET /patients/{patientId}/seuils
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 liste les seuils sur `/patients/{patientId}/seuils` ; l’équivalent V2 est `/v2/patients/{patientId}/seuils`. La rupture est acceptée pour utiliser le préfixe V2 sans déplacer les routes V1.

### POST /patients/{patientId}/seuils
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 crée un seuil sur `/patients/{patientId}/seuils` ; l’équivalent V2 est `/v2/patients/{patientId}/seuils`. La rupture est acceptée pour séparer les versions par URI.

### GET /patients/{patientId}/seuils/{seuilId}
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 lit un seuil sur `/patients/{patientId}/seuils/{seuilId}` ; l’équivalent V2 est `/v2/patients/{patientId}/seuils/{seuilId}`.

La rupture est acceptée pour préserver l’URI V1 et réserver le préfixe `/v2` aux nouveaux appels.

### PATCH /patients/{patientId}/seuils/{seuilId}
- :warning: API path removed without deprecation

**Commentaire** — Un client V1 modifie un seuil sur `/patients/{patientId}/seuils/{seuilId}` ; l’équivalent V2 est `/v2/patients/{patientId}/seuils/{seuilId}`. La rupture est acceptée pour versionner le chemin.

En plus, V2 rend `If-Match` obligatoire ; cette différence n’apparaît pas comme une modification de paramètre dans ce rapport, car oasdiff constate d’abord que l’URI complète a changé.

## Portée du rapport

Ces alertes signalent que les chemins V1 ne sont pas repris sans préfixe dans le document V2 ; elles ne signifient pas que `openapi.yaml` a été modifié. La comparaison décrit la rupture voulue entre deux versions majeures.

La CI compare séparément la V2 d’une pull request à la V2 de la branche par défaut. Elle ne compare pas V1 à V2, afin de ne pas faire échouer chaque changement sur la rupture déjà acceptée ici.
