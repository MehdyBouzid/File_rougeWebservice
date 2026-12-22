# ADR 0001 — Versionnement de l’API

- **Statut :** accepté
- **Date :** 2026-12-03

## Contexte

L’API Veillo est consommée par deux types de clients :

- le simulateur IoT, qui envoie un lot de mesures par minute ;
- une application mobile externe, utilisée par les patients et les soignants. Elle n’est pas développée par l’équipe.

Le simulateur est contrôlable par l’équipe du projet. En revanche, la cadence de mise à jour de l’application mobile n’est pas définie. Pour la décision, nous considérons qu’un client mobile peut rester installé sans être mis à jour immédiatement. Il faut donc pouvoir faire évoluer l’API sans casser les clients qui utilisent déjà la V1.

Pour la décision, nous considérons qu’un client mobile peut rester installé sans être mis à jour immédiatement. Il faut donc pouvoir faire évoluer l’API sans casser les clients qui utilisent déjà la V1.

### Pourquoi deux contrats ?

Le TP6 apprend à faire évoluer une API sans imposer une mise à jour simultanée à tous ses clients. La [V1](../../openapi/openapi.yaml) reste la référence des clients existants.

La [V2](../../openapi/openapi-v2.yaml) décrit la cible de migration. Les conserver côte à côte permet de mesurer la rupture avant de déployer les nouvelles routes.

## Cadre du TP6

**Exigences du support officiel** (`tp-06-versioning-cache.pdf`, pages 1 et 2) :

- créer `openapi/openapi-v2.yaml` et passer `info.version` à `2.0.0` ;
- introduire une évolution cassante qui justifie la V2, tout en conservant les chemins existants de la V1 ;
- exécuter le lint Spectral sur les deux contrats dans la CI ;
- fournir un rapport oasdiff V1/V2 commenté ;
- comparer la V2 à la V2 dans la CI pour prévenir les futures ruptures ;
- justifier la stratégie dans un ADR (ce document).

**Extension facultative** — l’implémentation des routes `/v2` n’est pas exigée (page 3 du support). Le TP demande le contrat V2, pas son code.

### Quelle version lit-on ?

Les deux fichiers utilisent la même spécification **OpenAPI 3.1.0** (`openapi`). Le champ `info.version` identifie la version du document. Le client choisit la version de l’API par l’URL.

| API | `info.version` | Exemple de chemin |
|---|---|---|
| V1 | `0.1.0` | `/patients/{patientId}/seuils/{seuilId}` |
| V2 | `2.0.0` | `/v2/patients/{patientId}/seuils/{seuilId}` |

### Rupture sur le PATCH d’un seuil

**La rupture porte sur la validation de la requête.** Un client généré à partir de la [déclaration V1](../../openapi/cache/components/parameters/parameters.yaml) peut omettre `If-Match` (`required: false`).

La [déclaration V2](../../openapi/cache/components/parameters/parameters-v2.yaml) impose cet en-tête (`required: true`). Un validateur V2 peut donc rejeter cette omission avant le Service.

En V1, cette souplesse laisse le [Service Seuils](../../backend/src/features/thresholds/services/thresholds.service.ts) produire `428` si l’en-tête manque. Il exige déjà la précondition pour modifier un seuil.

Si un autre soignant a modifié le seuil depuis sa lecture, l’ancien ETag ne correspond plus et le Service renvoie `412` pour éviter d’écraser la modification.

## Options considérées

### Préfixe d’URI

Exemples : `/patients/...` pour les routes V1 existantes et `/v2/patients/...` pour les routes V2.

- **Avantages :** la version est visible dans chaque URL, simple à tester, documenter et router ; les URI distinctes séparent naturellement les entrées de cache.
- **Inconvénients :** les clients V2 doivent utiliser de nouvelles URL ; il faut maintenir les contrats et routes des versions encore supportées.

### En-tête de version

Exemple : un en-tête `API-Version: 2`.

- **Avantages :** les URI restent identiques et la version est choisie par requête.
- **Inconvénients :** les clients doivent envoyer l’en-tête ; les passerelles, outils de test et caches doivent le prendre en compte, notamment avec une politique `Vary` correcte. La version est moins visible dans les journaux et les URL.

### Media type

Exemples : sélectionner la version avec un media type dédié dans `Accept` et éventuellement `Content-Type`.

- **Avantages :** le versionnement passe par la négociation de contenu HTTP et les URI restent stables.
- **Inconvénients :** les clients et outils doivent gérer les media types ; le routage, la documentation et le cache doivent tenir compte de la négociation, notamment de `Vary: Accept`. La version est moins immédiatement lisible qu’un préfixe d’URI.

## Décision

Nous versionnons l’API par préfixe d’URI. Les chemins existants sans préfixe restent ceux de la V1 ; aucun préfixe `/v1` ne leur est ajouté. Les nouvelles routes du contrat V2 utilisent `/v2`.

## Conséquences

### Cache

- Les URI V1 et V2 sont distinctes et constituent des entrées distinctes pour les caches HTTP.
- `ETag`, `If-None-Match` et `If-Match` restent des mécanismes HTTP par ressource ; ils ne remplacent pas le versionnement de l’API.
- Un ETag fort doit valider la représentation renvoyée par la version concernée. Le client renvoie l’ETag obtenu sur cette même ressource ; il ne doit pas le traiter comme un numéro de version.
- La politique `Cache-Control` reste à définir séparément, en tenant compte des données de santé et du retrait de consentement.

### Documentation et validation

**Spectral** vérifie que chaque contrat respecte les règles du projet. La [CI](../../.github/workflows/ci.yml) contrôle uniquement la V1. Le TP6 exige aussi le contrôle de la V2.

**OASDiff** détecte les ruptures entre deux contrats.

- Le [rapport V1/V2](../oasdiff-v1-v2.md) documente la rupture volontaire. Le changement de chemin masque la différence sur `If-Match` dans ce rapport. Il faut donc aussi comparer les déclarations du paramètre.
- La [comparaison V2/V2](../../.github/workflows/oasdiff-v2.yml) détecte les ruptures ultérieures sur les pull requests vers la branche par défaut, si celle-ci possède déjà une V2.

**Schemathesis** vérifie les réponses HTTP du serveur à partir du contrat V1. Les [essais locaux](../../openapi/schemathesis/schemathesis.md) ont uniquement observé des `401` sur `GET /alerts`.

### Arrêt de la V1

La V1 est dépréciée à compter du **3 décembre 2026 à 00:00 UTC** et son arrêt est fixé au **3 juin 2027 à 00:00 UTC**, soit une période de transition de six mois. Chaque réponse d’une opération V1 annonce ces dates et la route V2 correspondante :

- `Deprecation: @1796256000` (date au format Unix défini par la RFC 9745) ;
- `Sunset: Thu, 03 Jun 2027 00:00:00 GMT` (date HTTP définie par la RFC 8594) ;
- `Link: </v2{chemin-et-requête}>; rel="successor-version"`.

Le [middleware V1](../../backend/src/common/http/v1-deprecation.middleware.ts) annonce l’échéance. Le retrait effectif reste à organiser après vérification des migrations ou des exceptions accordées.

### Migration des clients

**La migration est bloquée tant que les routes V2 ne sont pas disponibles.** Une fois celles-ci déployées, le client devra suivre ces étapes.

1. Utiliser l’URI indiquée par `Link` sur la réponse V1. Elle contient déjà le préfixe `/v2`.
2. Pour modifier un seuil, le lire en V2 avec `GET` et conserver son `ETag`.
3. Envoyer cet ETag dans `If-Match` lors du `PATCH` sur la même URI V2.

## État d’implémentation

- **V1** — Les 13 opérations du contrat sont marquées `deprecated: true`. Les routes métier sont présentes, mais leurs Guards répondent `401` en attendant le JWT du TP8. Les contrôles `428` et `412` décrits plus haut se trouvent après cette étape.
- **V2** — Le contrat existe et les derniers contrôles locaux documentés (Spectral et Redocly) étaient sans erreur. Les routes `/v2` annoncées par `Link` ne sont pas implémentées.

Le suivi du code est dans le [README du backend](../../backend/README.md#routes-et-traitements-présents).
