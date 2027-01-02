# Tests contractuels — Schemathesis (TP5)

Schemathesis génère des requêtes depuis OpenAPI et vérifie les réponses HTTP. Sur NestJS, les deux essais locaux de You couvrent uniquement le refus en `401` de `GET /alerts` sans jeton.

Ce guide prépare les tests du TP5. Les supports officiels ne sont pas présents dans le dépôt : confirmer les critères de livraison avec le PDF du formateur.

## Ce qu’est un test de contrat

Un test de contrat compare un échange réel aux règles décrites dans OpenAPI : statut, en-têtes, type de contenu et structure du JSON.

- **Test unitaire :** vérifie une fonction ou un Service isolé.
- **Test d’intégration :** vérifie plusieurs composants ensemble, par exemple Service, Repository et PostgreSQL.
- **Test de contrat :** vérifie ce qu’un client peut envoyer et recevoir. Il complète les deux précédents et les cas écrits à la main dans Bruno.

```text
OpenAPI → Schemathesis → requêtes générées → Prism ou backend
                              ↑                    │
                              └─ réponses comparées au contrat
```

Schemathesis peut explorer exemples, valeurs limites, données invalides et enchaînements d’opérations. Il ne déduit pas les règles métier qui ne sont pas exprimées dans le contrat.

## État actuel

- Le contrat est dans [openapi/](..) ; utiliser le [bundle généré](../openapi.bundle.yaml), sans le modifier manuellement.
- Sans jeton valide, les routes répondent `401` : voir l’[état du backend](../../backend/README.md#routes-et-traitements-présents).
- Les tests sont regroupés dans [backend/test/](../../backend/test). L’intégration Jest vérifie l’assemblage avec un double PostgreSQL ; les tests d’intégration métier restent à développer. `--passWithNoTests` est conservé : vérifier le nombre de tests, pas seulement le code de sortie.
- Les résultats et limites Prism/Bruno sont dans [mock-prism.md](../../docs/mock-prism.md#résultats-et-preuves).

Le backend [contrôle déjà ses réponses JSON](../../backend/README.md#validation-openapi-des-réponses) avec `express-openapi-validator`.

Schemathesis complète ce contrôle depuis l’extérieur : il peut générer des requêtes, examiner les headers et révéler des chemins non couverts par les tests écrits à la main.

## Espace de développement

Le [contrat source](../openapi.yaml) et son bundle servent aux essais locaux et à la CI. Le fichier [schemathesis.toml](schemathesis.toml) de Schemathesis 4.33.4 conserve le contrôle du schéma des réponses JSON, actif par défaut.

La configuration ne fixe ni URL cible, ni jeton, ni exclusion de contrôle. La commande Prism ci-dessous fournit ces options pour le mock uniquement.

Depuis la racine, le fichier de configuration doit être indiqué explicitement ; il est aussi accessible dans le volume Docker `/openapi`.

## Préparer les outils

Depuis la racine, suivre le [guide du bundle](../bundle.md#générer-et-mettre-à-jour) pour le régénérer puis le valider.

Schemathesis s’utilise via Docker, sans installation Python locale :

```bash
docker run --rm schemathesis/schemathesis:stable --version
```

Les commandes ont été utilisées avec Schemathesis `4.33.4`. Le tag `stable` peut évoluer : vérifier la version et l’aide `run --help` si les options changent.

Sur Docker Desktop (Mac et Windows), `host.docker.internal` permet au conteneur de joindre un service lancé sur l’hôte. Les commandes multi-lignes ci-dessous utilisent la syntaxe Bash.

## Premier essai avec Prism

### Terminal 1 — Démarrer Prism depuis la racine

```bash
npx @stoplight/prism-cli mock openapi/openapi.yaml -h 0.0.0.0
```

L’écoute sur `0.0.0.0` rend Prism joignable depuis Docker ; elle peut aussi l’exposer au réseau. Garder le terminal ouvert.

### Terminal 2 — Lancer Schemathesis depuis la racine

```bash
docker run --rm -v "$PWD/openapi:/openapi:ro" schemathesis/schemathesis:stable \
  --config-file /openapi/schemathesis/schemathesis.toml run \
  /openapi/openapi.bundle.yaml \
  --url http://host.docker.internal:4010 \
  -H "Authorization: Bearer test" \
  --phases examples,coverage --mode positive \
  --exclude-checks ignored_auth,unsupported_method,allow_header_conformance
```

- `--url` fixe l’adresse à tester.
- Le volume `:ro` rend le contrat accessible en lecture seule.
- Le jeton factice satisfait le contrôle de présence de Prism.
- `examples,coverage` joue les exemples et les cas de couverture.
- `positive` génère uniquement des données valides selon les schémas.
- Les trois exclusions évitent des contrôles incompatibles avec le mock.

**Résultat attendu** — les deux phases terminent sans échec. Les [résultats consignés](../../docs/mock-prism.md#résultats-et-preuves) indiquent la couverture réellement exercée ; ils ne valident pas le backend métier.

### Limites observées sur Prism

- `ST401` : n’importe quel jeton est accepté ; le contrôle `ignored_auth` est exclu pour le mock.
- `ST204` : une méthode non prévue reçoit `405` sans `Allow` ; les contrôles `unsupported_method` et `allow_header_conformance` sont exclus.
- `ST105` : un JSON mal formé a reçu `application/json` au lieu de `application/problem+json`. Ce cas négatif n’est pas couvert par le premier essai positif.

Des données invalides ont aussi provoqué un plantage de Prism autour de `sl-violations`. Ces limites ne doivent pas justifier des exclusions permanentes sur NestJS.

**Point ouvert** — certains identifiants générés ont conduit à des réponses Prism `405` (`ST103`). Le schéma `Identifier` ne fixe pas encore leur type. Signaler ces cas sans inventer de format.

## Tester une seule opération

Ajouter une option à la commande `run` :

```bash
--include-operation-id getPatientThreshold
```

Ou sélectionner le domaine :

```bash
--include-tag Seuils
```

Les `operationId` sont dans les fichiers `paths/` de chaque ressource : voir l’[architecture des contrats](../architecture-api.md). Les tags actuels sont `Mesures`, `Patients`, `Alertes`, `Consentements` et `Seuils`.

## Comprendre et reproduire un échec

1. Lire l’opération, la requête envoyée, le statut reçu et le contrôle en échec.
2. Rejouer le `curl` fourni dans le rapport.
3. Conserver le `--seed <nombre>` affiché pour reproduire la génération.
4. Comparer le cas au YAML : défaut du backend, limite du mock ou contrat incomplet ?
5. Signaler à l’équipe les défauts du contrat avant toute modification des sources.

Pour comprendre un code :

```bash
docker run --rm schemathesis/schemathesis:stable explain ST103
```

Lire aussi le nombre d’opérations et de cas réellement exécutés. Les schémas ouverts, notamment les enveloppes de listes, limitent ce que l’outil peut vérifier.

## Résultats de You sur NestJS V1

**207 cas réussis, tous en `401 Unauthorized`, sur la seule opération `listAlerts` (`GET /alerts`).** Sans jeton, le Guard arrête la requête avant le Service.

L’avertissement `Authentication failed` signale cette limite. Aucun cas n’a obtenu une liste d’alertes.

You a reconstruit le backend et lancé `node dist/main.js` sur l’hôte, port `3300`, avec PostgreSQL 17 jetable sans migrations. `GET /health/live` a répondu `200`.

Schemathesis 4.33.4 a utilisé le bundle V1 et la configuration TOML, sans les exclusions Prism.

| Essai | Générés | Réussis | Échecs |
| --- | ---: | ---: | ---: |
| Exemples et couverture en mode positif | 24 | 24 | 0 |
| Exemples, couverture et fuzzing avec tous les contrôles | 183 | 183 | 0 |

La couverture maximale rapportée atteint **1 opération sur 13, 6 paramètres sur 29 et 1 réponse sur 63**.

Un contrôle séparé avec `curl` a confirmé sur le `401` les en-têtes `Content-Type: application/problem+json`, `WWW-Authenticate: Bearer`, `Deprecation`, `Sunset` et `Link` vers `/v2/alerts`.

### Rejouer les deux essais

Depuis la racine sur Docker Desktop, avec le backend de test déjà disponible sur le port `3300`, lancer le premier essai.

```bash
docker run --rm -v "$PWD/openapi:/openapi:ro" -w /tmp schemathesis/schemathesis:stable \
  --config-file /openapi/schemathesis/schemathesis.toml run /openapi/openapi.bundle.yaml \
  --url http://host.docker.internal:3300 --include-operation-id listAlerts \
  --phases examples,coverage --mode positive
```

Pour le second essai, remplacer toute la dernière ligne par `--checks all --phases examples,coverage,fuzzing`.

Pour retrouver la génération observée, utiliser la même version, le même contrat et ajouter `--seed` avec la graine de l’essai.

- **Essai 1** — `11906071009742438780220392729292878868`
- **Essai 2** — `277190811429338847931286787247701389242`

### Limites et reprise après le JWT du TP8

Les essais locaux ne couvrent ni les 12 autres opérations, ni la V2, ni le démarrage complet sous Compose, ni l’exécution GitHub Actions. Ils ne démontrent aucun accès métier à PostgreSQL.

Après l’implémentation du JWT du TP8, utiliser de véritables jetons de test, sans mock d’authentification, et une [base isolée et réinitialisable](../../docs/tests/integration-testing.md#isoler-et-réinitialiser-les-données) avec migrations et données fictives.

Le Compose habituel cible la base de développement.

1. Rejouer `listAlerts` avec une identité autorisée et vérifier le succès, les filtres et la pagination.
2. Vérifier les droits selon les identités, les scopes et les objets, puis les données invalides.
3. Étendre aux écritures et aux préconditions HTTP sur les routes concernées (`ETag`, `If-Match`, `428`), puis aux tests à état.

- **Fuzzing :** générer de nombreuses variantes de requêtes pour explorer des cas difficiles à prévoir à la main.
- **Tests à état :** enchaîner des opérations en réutilisant les données obtenues aux étapes précédentes, lorsque les liens du contrat le permettent.

Ne pas conserver automatiquement les exclusions Prism.

Le backend doit respecter les en-têtes, les préconditions et la distinction [401 / 403 / 404](../../docs/api-review.md) ; accepter indifféremment `401` ou `403` ne vérifie pas cette politique.

**À valider** — `--baseline <fichier>` enregistre les échecs acceptés pour ne pas bloquer les essais suivants. L’utiliser seulement après accord de l’équipe, pas pour masquer un défaut.

## Place dans la CI

La CI doit rejouer les tests sur les contributions et signaler les régressions. Un échec Schemathesis renvoie un code non nul et fait échouer le job.

Le job `contract` de [ci.yml](../../.github/workflows/ci.yml) démarre PostgreSQL, construit le backend, applique les migrations et démarre l’API en `development`. Il lit les jetons affichés par l’émetteur de test, les masque, puis lance Schemathesis une fois par scope (`montre`, `patient`, `soignant`) avec `--checks all`.

**Essais locaux du 29/12/2026** (4.33.4) : `montre` et `patient` réussissent. `soignant` échoue, avec des cas qui varient d’un essai à l’autre :

| Échec | Cause | Correction possible, à valider |
|---|---|---|
| `ST202` sur `startDate` et `endDate` | le contrat accepte toute chaîne, l’API exige RFC 3339 | `format: date-time` |
| `ST202` sur `PATCH /alerts/{alertId}` | `AlertUpdate` accepte des propriétés que l’API refuse | `additionalProperties: false` |
| `ST202` sur `patientId`, `ST103` (`405`) sur un chemin | `Identifier` sans type | `type: string`, `format: uuid` |
| `ST202` quand `startDate` > `endDate` | règle entre deux champs, non exprimable dans OpenAPI | désactiver `positive_data_acceptance` pour les deux listes avec période |

Aucune exclusion ni modification de contrat n’a été appliquée.

Le workflow séparé [schemathesis.yml](../../.github/workflows/schemathesis.yml) reste désactivé.

Pour exporter les résultats, les options `--report junit --report-dir <dossier>` existent dans l’aide consultée, mais l’export n’a pas été testé.

Ne pas versionner `schemathesis-report/` ni `schema-coverage.html`, et ne pas publier de secrets ou de données de santé dans les rapports.

## Livraison et décisions ouvertes

Critères de travail à confirmer avec le PDF du TP5 :

- Une commande reproductible depuis un clone propre et un essai Prism terminé, avec exclusions expliquées.
- Pour chaque opération backend disponible : essai positif, puis élargi ; échecs corrigés ou signalés.
- Un workflow vert sur pull request et un compte rendu court des commandes, résultats et décisions.
- Aucune modification du contrat OpenAPI sans validation.

**Restent à décider** — types des identifiants, politique de baseline et de rapports, exigences exactes du TP5.
