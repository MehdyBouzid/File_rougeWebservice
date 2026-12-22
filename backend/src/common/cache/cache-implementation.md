# Cache HTTP — Implémentation

Le cache HTTP des seuils est implémenté : les Controllers produisent les ETag forts des représentations et traitent `If-None-Match`; le Service vérifie `If-Match` dans la transaction du PATCH.

Le [contrat du cache](../../../../openapi/cache/cache-contract.md) reste la référence des échanges HTTP, des règles de sécurité et des décisions ouvertes.

Le [contrat Seuils](../../../../openapi/thresholds/thresholds-contract.md#requêtes-conditionnelles-etag) décrit la transaction prévue pour les modifications concurrentes.

## Fichiers concernés

- [etag.util.ts](etag.util.ts) : calcul et comparaison des ETag, indépendamment de NestJS et de PostgreSQL.
- [etag.util.spec.ts](../../../test/unit/common/cache/etag.util.spec.ts) : tests unitaires du calcul et des comparaisons.

Le cache est en mémoire HTTP, sans module, interceptor ou Redis supplémentaire.

## Où raccorder la logique ?

Le Service conserve les règles métier et les transactions. Les utilitaires restent indépendants des accès aux données et des autorisations.

Respecter les [contrôles d’accès avant les préconditions](../../../../openapi/cache/cache-contract.md#vérifier-les-accès-avant-les-préconditions), sans exposer de donnée de santé dans les headers ou les logs.

### GET : lire un seuil

Le Controller obtient les données autorisées depuis le Service et prépare la représentation `Threshold`. Il appelle ensuite les utilitaires, puis choisit le statut et les en-têtes.

### POST : renvoyer l’ETag du seuil créé

```text
Service    → crée le seuil et renvoie son état enregistré
Controller → prépare Threshold → calcule l’ETag
           → 201 + Location + ETag
```

Utiliser le même calcul que pour le GET et le PATCH : un même état enregistré doit produire le même ETag.

Calculer depuis l’état enregistré, pas depuis le corps reçu : les colonnes [`NUMERIC(6, 2)`](../../persistence/migrations/1794929035069-CreateThresholds.ts) peuvent arrondir les bornes. La normalisation des nombres reste à valider.

### PATCH : comparer If-Match dans la transaction

Le Controller transmet la valeur de `If-Match` au Service. La comparaison se fait **dans la transaction du Service**, sur la ligne verrouillée.

Comparer avant la transaction laisserait une autre modification s’intercaler avant l’écriture.

```text
BEGIN
  SELECT … FOR UPDATE     → seuil absent ou hors périmètre : 404
  If-Match absent         → 428
  calculer l’ETag courant → différent de If-Match : 412
  valider et écrire       → 400 ou 409
COMMIT
Controller → 200 + Threshold + ETag du nouvel état
```

La comparaison est forte : une valeur préfixée par `W/` ne correspond jamais. Elle peut rester une fonction pure à côté des autres utilitaires, appelée par le Service, avec ses tests unitaires.

Une erreur annule la transaction. Le [contrat Seuils](../../../../openapi/thresholds/thresholds-contract.md#requêtes-conditionnelles-etag) détaille le verrou et l’index unique.

Le [ThresholdsService](../../features/thresholds/services/thresholds.service.ts) exécute le PATCH dans une transaction `READ COMMITTED`, contrôle l’accès et verrouille le consentement actif puis la ligne du seuil.

Il répond `404`, `428` sans `If-Match`, ou `412` si l’ETag fort ne correspond pas, avant de valider ou d’écrire.

## Protections et validation

Les deux comportements ci-dessous ont été reproduits sur une application NestJS minimale, hors dépôt, avec Express `5.2.1`.

### ETag automatique Express désactivé

Par défaut, Express ajoute un ETag **faible** aux réponses avec un corps et répond `304` à un GET dont `If-None-Match` correspond. [main.ts](../../main.ts) désactive ce [réglage `etag`](https://expressjs.com/en/5x/api/application/#options-for-etag-setting) afin que les Controllers appliquent uniquement les règles du cache documentées.

Cela évite notamment :

- un ETag non contractuel sur les collections et les autres routes ;
- un ETag faible si un Controller omet son ETag fort ;
- un `304` généré automatiquement avant le contrôle applicatif des accès.

### Le ValidationPipe passe avant le Controller

NestJS exécute les [guards, puis les pipes, puis le Controller](https://docs.nestjs.com/faq/request-lifecycle).

Avec un corps validé par le `ValidationPipe` global, un PATCH invalide recevrait `400` avant que le Controller ou le Service puisse répondre `404`, `428` ou `412`. Le contrat exige pourtant `401 → 403 → 404 → 428 → 412 → 400 ou 409`.

**Implémenté** — le Service valide le corps du PATCH à la main, avec un pipe de validation créé par `createGlobalValidationPipe`, après les préconditions `404` et `428`.

Le [contrat Seuils](../../../../openapi/thresholds/thresholds-contract.md#requêtes-conditionnelles-etag) décrit cet ordre. Le pipe global n’est pas modifié.

**Reste à arbitrer :**

- Un contrôle d’`If-Match` placé dans un guard ne remplace pas la comparaison dans la transaction.
- Un JSON mal formé est rejeté en `400` lors de la lecture du corps, avant les guards : ce cas est à arbitrer.

## Tests

Les tests unitaires dans [test/unit/common/cache/](../../../test/unit/common/cache/) couvrent la stabilité et le changement des ETag ainsi que les comparaisons `If-None-Match` et `If-Match` : valeurs absentes, différentes, faibles, listes et `*`.

Les tests HTTP des seuils vérifient les ETag forts, `304` sans corps et l’absence d’ETag sur la collection.

Les tests d’intégration du contrat couvrent aussi les réponses HTTP et les préconditions. Les scénarios exigeant une authentification réelle restent limités tant que JWT n’est pas raccordé.

Les [commandes de test](../../../../docs/tests/test-commands.md#cibler-un-fichier) permettent de lancer les tests ciblés.

## Décisions restantes

- Le calcul actuel utilise SHA-256 sur la sérialisation JSON de la représentation `ThresholdDto`; les tags faibles ne satisfont pas `If-Match`, et `If-Match: *` est accepté si le seuil existe.
- La politique `Cache-Control` et le traitement des en-têtes mal formés restent à préciser dans le [contrat du cache](../../../../openapi/cache/cache-contract.md#décisions-restant-à-valider).
- Les routes restent fermées en `401` tant que l’authentification JWT n’est pas raccordée.
