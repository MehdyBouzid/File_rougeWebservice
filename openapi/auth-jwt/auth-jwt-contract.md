# Contrats API — Authentification JWT

Ce guide décrit comment le contrat OpenAPI déclare l’authentification. Il documente pour l’instant un seul fichier : [security.yaml](components/security.yaml).

Sources : [security.yaml](components/security.yaml), référencé par [openapi.yaml](../openapi.yaml) dans `components.securitySchemes`. Conception : [sécurité](../../docs/design.md#7-sécurité) et [règles d’accès communes](../../docs/api.md#règles-daccès-communes).

## Rôle de security.yaml

Le fichier définit un schéma de sécurité nommé `bearerAuth`. Le contrat le déclare une seule fois, puis le réutilise :

- `openapi.yaml` le rend obligatoire par défaut avec `security: - bearerAuth: []` ;
- chaque opération indique le scope qu’elle exige, par exemple `bearerAuth: [soignant]`.

Pour un schéma `http`, OpenAPI 3.1 autorise cette liste de noms de rôles. Le contrat étant en 3.1.0, la déclaration est conforme ; en 3.0, la liste devrait rester vide.

## Termes utilisés

- **Resource Server :** l’API protège ses données et vérifie les jetons. Elle n’en délivre pas.
- **JWKS :** l’ensemble des clés publiques qui permettent de vérifier la signature d’un jeton.
- **Claim :** une information portée par le jeton, par exemple `sub` (l’identifiant de l’appelant) ou `exp` (sa date d’expiration).
- **Scope :** le droit d’appeler un type d’opération. Ici : `montre`, `patient` ou `soignant`.

## Les quatre propriétés

```yaml
bearerAuth:
  type: http
  scheme: bearer
  bearerFormat: JWT
```

- **`bearerAuth`** est le nom du schéma. Les opérations s’y réfèrent par ce nom.
- **`type: http`** indique que l’authentification passe par l’en-tête HTTP standard `Authorization`.
- **`scheme: bearer`** impose la forme `Authorization: Bearer <jeton>`. « Bearer » signifie « porteur » : quiconque présente un jeton valide est accepté, sans autre preuve que sa possession. Trois notions restent distinctes :
  - **posséder** un jeton ;
  - être **authentifié** : le jeton est valide (signature, expiration, émetteur, audience) ;
  - être **autorisé** : le scope de l’opération et les contrôles d’objet et de consentement permettent l’action.

  Un jeton valide ne garantit donc pas l’accès à une ressource.
- **`bearerFormat: JWT`** indique que ce jeton est un JWT. Ce champ est une indication pour les lecteurs et les outils ; OpenAPI ne vérifie rien avec lui.

## Règles de la description

La propriété `description` résume les règles du contrat.

**Vérification du jeton**
- L’API est un Resource Server : toutes les routes du contrat exigent un JWT et l’API n’en émet aucun. La seule route publique est la sonde d’exploitation `GET /health/live`, hors contrat, qui ne retourne aucune donnée métier.
- La signature RS256 est imposée côté serveur et vérifiée via JWKS.
- Les claims `iss`, `aud` (cette API), `exp` et `sub` sont exigés présents, `sub` non vide.

**Droits**
- Le claim `scope` est une chaîne égale à `montre`, `patient` ou `soignant`. Une valeur absente, vide, multiple ou inconnue rend le jeton invalide (`401`).
- L’identité métier est résolue en base à chaque requête à partir de `sub`.
- Ordre des contrôles : jeton, association du `sub`, scope et type (`403`), puis objet et consentement (`404`).
- Le scope autorise une opération, pas l’accès à un objet : les contrôles d’objet et de consentement suivent.

**Réponses d’erreur**
- `401` : authentification, y compris `sub` sans association et jeton au `scope` non conforme. `403` : jeton bien formé dont le scope ou le type d’identité ne permet pas l’opération. `404` : objet inexistant ou hors périmètre.
- Toute exception de la vérification du jeton donne `401` avec `Bearer error="invalid_token"`, y compris un JWKS inaccessible. Une erreur interne hors vérification (base indisponible, route sans scope déclaré, identité incohérente) donne un `500` générique ; le contrat le déclare (composant `InternalServerError`, `type` `https://veillo.local/errors/internal-error`, sans `WWW-Authenticate`) sur toutes les opérations protégées de V1 et de V2 ; décision tranchée, voir la [conception](../../docs/design.md#7-sécurité).
- Les erreurs ne révèlent ni la cause du refus, ni le `sub`, ni l’existence d’une identité ou d’un objet.
- Le fournisseur et le flux OAuth restent à valider.

## Envoyer le jeton

Le client place le jeton dans l’en-tête `Authorization` de chaque requête :

```http
GET /patients HTTP/1.1
Authorization: Bearer <jeton>
```

## Contrat et application réelle

`security.yaml` décrit ce que le backend doit faire ; il ne l’applique pas. Les outils de contrat ne vérifient aucun jeton :

- **Spectral** contrôle l’écriture du contrat. La règle `security-roles-known` vérifie, sans exécuter l’API, que les noms de scopes déclarés dans les opérations sont `montre`, `patient` ou `soignant`.
- **Prism** simule les réponses : il attend un en-tête Bearer, mais accepte n’importe quel jeton.

La vérification réelle des signatures, des claims et des permissions se fait à l’exécution, dans le backend. Le Guard JWT protège les routes. L’état exact (implémenté, testé, raccordé) est suivi dans le [README du backend](../../backend/README.md#tp-s8--authentification-et-autorisation).
