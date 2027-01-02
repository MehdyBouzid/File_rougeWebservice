# Architecture de `auth-jwt`

**Statut : implémenté.** La [validation](#8-validation) précise ce que les tests couvrent.

Références : [règles de sécurité](../../../../docs/design.md#7-sécurité) · [contrat JWT](../../../../openapi/auth-jwt/auth-jwt-contract.md) · [avancement](../../../../docs/avancement.md#reprise)

## 1. Objectif

Identifier l'appelant d'une route protégée de l'API Veillo et vérifier qu'il peut l'appeler.

L'API est un **Resource Server** : elle vérifie les jetons d'un émetteur externe.

## 2. Périmètre

Dans la feature :

- vérification du jeton ;
- association du `sub` à un patient ou à un soignant ;
- contrôle du scope exigé par la route.

Hors de la feature :

- émission et révocation des jetons ;
- consentement ;
- accès à chaque objet, contrôlé par les Services métier.

`GET /health/live` reste public.

## 3. Règles d'accès

### L'API ne signe aucun jeton

La règle vaut dans tous les environnements, développement compris.

### Jeton accepté

- En-tête exactement `Bearer <jeton>`, schéma insensible à la casse.
- Signature `RS256` vérifiée avec le JWKS de l'émetteur.
- `iss` et `aud` conformes à la configuration.
- `exp` obligatoire, `nbf` contrôlé s'il est présent.
- `sub` textuel non vide.
- `scope` exactement égal à `montre`, `patient` ou `soignant`.

### Identité relue en base

L'association du `sub` est lue à chaque requête. Retirer l'association coupe l'accès dès la requête suivante.

### Concordance des droits

Le type d'identité en base, le scope du jeton et le scope de la route doivent concorder.

### Cible issue de la base

Une identité `MONTRE` ou `PATIENT` désigne un patient, une identité `SOIGNANT` désigne un soignant. Le jeton ne choisit pas la cible. Une contrainte `CHECK` impose une seule cible par `sub`.

### Accès à l'objet

Le Service métier vérifie que l'appelant peut accéder à l'objet demandé et répond `404` sinon. Exemple : sur `POST /measurements`, une montre qui envoie le `patientId` d'un autre patient reçoit `404`.

### Refus sans fuite

- Tous les `401` portent le même message, tous les `403` aussi.
- Les journaux reçoivent un code `jose`, un nom de classe ou un motif fixe, jamais le jeton, le `sub` ni un message d'erreur.

## 4. Architecture

### Composants

- [`AuthJwtGuard`](guards/auth-jwt.guard.ts) : lit l'en-tête, orchestre la vérification, pose `request.user` et annonce le refus.
- [`JwtVerifierService`](services/jwt-verifier.service.ts) : vérifie le jeton et en extrait `subject` et `scope`.
- [`AuthIdentityService`](services/auth-identity.service.ts) : associe le `subject` à une identité autorisée sur la route.
- [`AuthIdentitiesRepository`](repositories/auth-identities.repository.ts) : lit une association par `sub`.
- [`AuthJwtConfig`](config/auth-jwt.config.ts) : lit et valide les variables d'environnement.
- [`createRemoteKeyResolver`](config/auth-jwt-key-resolver.ts) : construit la source des clés publiques.
- [`AuthJwtModule`](auth-jwt.module.ts) : assemble les providers.

Éléments de support :

- [`RequiredScope`](decorators/required-scope.decorator.ts) : scope exigé par une route ou un Controller.
- [`constants/`](constants/) : scopes reconnus, messages d'erreur, token d'injection.
- [`AuthIdentity`](entities/auth-identity.entity.ts) et [`AuthIdentityType`](enums/auth-identity-type.enum.ts) : modèle de la table `identite_authentification`.
- [Requêtes authentifiées](interfaces/authenticated-request.interface.ts) : types de `request.user` pour les Controllers.
- [`describeErrorForLog`](utils/describe-error-for-log.ts) : résume une erreur sans donnée sensible.

### Dépendances (implémenté)

```mermaid
flowchart TB
  subgraph auth-jwt
    G[AuthJwtGuard]
    V[JwtVerifierService]
    I[AuthIdentityService]
    R[AuthIdentitiesRepository]
    C[AuthJwtConfig]
    K[AUTH_JWT_KEY_RESOLVER]
  end
  G --> V
  G --> I
  V --> C
  V --> K
  K --> C
  I --> R
  R --> DB[(PostgreSQL)]
  K --> J[JWKS de l'émetteur externe]
```

`AuthJwtModule` exporte `JwtVerifierService` et `AuthIdentityService`. Nest crée le Guard dans le module du Controller protégé : ces deux exports lui suffisent.

`AuthJwtConfig` sert à la fois de classe et de token d'injection. `AUTH_JWT_KEY_RESOLVER` est un token nommé, car un résolveur de clés est une fonction.

## 5. Contrats techniques

### Configuration

Une variable absente ou invalide arrête le démarrage. L'erreur nomme la variable sans reprendre sa valeur.

| Variable | Contrainte |
| --- | --- |
| `AUTH_JWT_ISSUER` | Obligatoire, sans espace au bord |
| `AUTH_JWT_AUDIENCE` | Obligatoire, sans espace au bord |
| `AUTH_JWT_JWKS_URL` | Obligatoire, `http` ou `https` |

Avec `NODE_ENV=production`, `AUTH_JWT_JWKS_URL` doit utiliser `https`. Les clés sont lues à la première vérification, pas au démarrage.

### `request.user`

- Montre ou patient : `{ patientId }`.
- Soignant : `{ caregiverId }`.

### Erreurs

| Cause | Statut | `WWW-Authenticate` |
| --- | --- | --- |
| Aucun jeton Bearer | `401` | `Bearer` |
| En-tête Bearer mal formé | `401` | `Bearer error="invalid_token"` |
| Jeton refusé | `401` | `Bearer error="invalid_token"` |
| JWKS inaccessible | `401` | `Bearer error="invalid_token"` |
| `sub` sans association | `401` | `Bearer error="invalid_token"` |
| Type d'identité ou scope incompatible | `403` | `Bearer error="insufficient_scope"` |
| Route sans scope | `500` | aucun |
| Identité sans cible en base | `500` | aucun |
| Panne de base ou erreur inattendue | `500` | aucun |

[`ProblemDetailsFilter`](../../common/http/problem-details.filter.ts) met le corps au format `application/problem+json`.

### Protéger une route

1. Importer `AuthJwtModule` dans le module du Controller.
2. Appliquer le Guard et déclarer le scope, sur la classe ou sur la méthode :

```ts
@UseGuards(AuthJwtGuard)
@RequiredScope('soignant')
```

3. Ajouter la route à la table de [route-scopes.spec.ts](../../../test/unit/features/auth-jwt/route-scopes.spec.ts), complétée à la main.

**Il n'y a pas de Guard global : une route sans `@UseGuards` reste publique.**

## 6. Déroulement d'une requête (implémenté)

```mermaid
sequenceDiagram
  participant C as Client
  participant G as AuthJwtGuard
  participant V as JwtVerifierService
  participant I as AuthIdentityService
  participant DB as PostgreSQL
  participant H as Controller et Service métier

  C->>G: Authorization: Bearer + jeton
  G->>G: lire le scope exigé
  break route sans scope
    G-->>C: 500
  end
  break pas de schéma Bearer
    G-->>C: 401 Bearer
  end
  break schéma Bearer mal formé
    G-->>C: 401 invalid_token
  end
  G->>V: verifyToken(jeton)
  break jeton refusé
    V-->>G: 401
    G-->>C: 401 invalid_token
  end
  V-->>G: subject, scope
  G->>I: resolveAuthorizedUser
  I->>DB: findBySub
  break aucune association
    I-->>G: 401
    G-->>C: 401 invalid_token
  end
  break type ou scope incompatible
    I-->>G: 403
    G-->>C: 403 insufficient_scope
  end
  I-->>G: patientId ou caregiverId
  G->>H: request.user posé
  H-->>C: réponse, ou 404 si l'objet est inaccessible
```

Le scope exigé est lu sur la méthode, sinon sur la classe, avant l'en-tête : une route mal déclarée échoue quel que soit l'appelant.

## 7. Décisions et limites

### Émetteur séparé de l'API

L'API ne détient ni clé privée ni jeton de test. Alternative écartée : signer des jetons de développement dans l'API. Limite : un émetteur externe est nécessaire, même en local.

### Guard appliqué route par route

Le Guard accède aux métadonnées de la route avant le handler. Limite : un oubli laisse la route publique.

### Décorateur `Reflector.createDecorator<AuthScope>()`

Décorateur natif et typé, sans clé chaîne à synchroniser.

### Algorithme imposé par le serveur

`algorithms: ['RS256']` empêche le jeton de choisir son algorithme. Changer d'algorithme demande une modification du code.

### Claims obligatoires

Les options `issuer` et `audience` de `jose` rendent `iss` et `aud` obligatoires, `requiredClaims` ajoute `exp` et `sub`. Le vérificateur contrôle lui-même le type du `sub`.

### Cache du JWKS

Cache de 10 minutes, temporisation de 30 secondes entre deux rechargements, délai de 5 secondes. Limite : une clé retirée peut rester acceptée jusqu'à l'expiration du cache.

### Échec de vérification traduit en `401`

Toute exception de `jwtVerify` devient `401`. Limite : une panne du JWKS se voit seulement dans les journaux.

### Identité lue en base à chaque requête

La révocation d'une association est immédiate et le jeton ne choisit pas la cible. Limites : une requête SQL par appel ; la table est alimentée hors de l'API.

### Fonctions autonomes

`createRemoteKeyResolver` est une fabrique et `describeErrorForLog` un utilitaire. Ils n'ont ni état ni dépendance injectée propre.

## 8. Validation

### Tests automatisés

- [Unitaires](../../../test/unit/features/auth-jwt/) : configuration, source des clés, vérificateur, identité, Guard, chaîne HTTP, scopes des routes.
- [Intégration `auth-jwt`](../../../test/integration/auth-jwt.int-spec.ts), avec un émetteur JWKS de test et PostgreSQL : identités résolues, clés mises en cache, émetteur indisponible, base coupée.
- [Intégration sécurité](../../../test/integration/security.int-spec.ts) : refus et droits sur les routes métier.
- [E2E](../../../test/e2e/) : accès par feature (`*-access.e2e-spec.ts`).

**Non couvert :** émetteur de production, rotation des clés, expiration du cache JWKS.

### Essai en local

[compose.dev.yaml](../../../../compose.dev.yaml) ajoute l'[émetteur de test](../../../scripts/test-issuer.mjs), qui génère une paire RS256 en mémoire et publie son JWKS. L'émetteur partage le réseau du backend : le JWKS reste sur `127.0.0.1`, invisible de l'hôte. Les commandes sont en [section 9](#9-commandes-utiles).

- L'[amorçage](../../../scripts/seed-test-identities.mjs) crée les `sub` `dev-montre`, `dev-patient` et `dev-soignant`, sans consentement. Il n'accepte que `NODE_ENV=development` ou `test`.
- `compose.yaml` seul démarre l'API en `production` par défaut, sans émetteur de test.

## 9. Commandes utiles

Développement uniquement. Les commandes se lancent depuis la racine, avec un fichier `.env` renseigné d'après `.env.example`.

### Démarrer l'ensemble

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --build -d
```

Applique les migrations en attente, crée les identités de test, puis lance PostgreSQL, l'API et l'émetteur. Résultat : la commande se termine sans erreur.

### Vérifier les conteneurs

```bash
docker compose -f compose.yaml -f compose.dev.yaml ps -a
```

Montre l'état des services. Résultat : `postgres`, `backend` et `test-issuer` en cours d'exécution, `postgres` marqué `healthy`, `dev-setup` terminé avec le code `0`.

### Récupérer les trois JWT

```bash
docker compose -f compose.yaml -f compose.dev.yaml logs test-issuer
```

Résultat : trois lignes `TEST TOKEN montre:`, `TEST TOKEN patient:` et `TEST TOKEN soignant:`, suivies chacune d'un jeton valable une heure.

### Renouveler des JWT expirés

```bash
docker compose -f compose.yaml -f compose.dev.yaml restart test-issuer
```

Génère une nouvelle paire de clés et trois nouveaux jetons. Relire ensuite les journaux : les **trois dernières** lignes sont les bonnes.

Résultat : un nouveau jeton peut recevoir `401` pendant les 30 secondes qui suivent la dernière lecture du JWKS, puis il est accepté.

### Appeler l'API avec le jeton soignant

```bash
SOIGNANT_JWT=$(docker compose -f compose.yaml -f compose.dev.yaml logs --no-log-prefix test-issuer | grep '^TEST TOKEN soignant: ' | tail -1 | awk '{print $4}')
curl -i -H "Authorization: Bearer $SOIGNANT_JWT" http://localhost:3000/patients
```

La première ligne place le dernier jeton soignant dans une variable, sans l'afficher. Le port suit `BACKEND_PORT`, `3000` par défaut.

Résultat : `200` et une page JSON. La liste `items` est vide tant qu'aucun consentement n'autorise le soignant de test.

### Arrêter sans perdre les données

```bash
docker compose -f compose.yaml -f compose.dev.yaml down
```

Supprime les conteneurs et le réseau. Résultat : le volume PostgreSQL est conservé. **Ne pas ajouter `-v`**, qui l'efface.
