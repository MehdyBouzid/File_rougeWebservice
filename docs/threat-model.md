# Modèle de menaces : authentification et autorisation de l'API Veillo

État du code au 29/12/2026 (copie de travail non commitée). Chemins du code relatifs à `backend/src/`, au format `fichier:ligne`.
Méthode : STRIDE et OWASP API Security Top 10, par lecture du code. **Fait** = observé dans le code ou par un contrôle cité ; **recommandation** = non appliquée.
Conception de référence : [design.md, section 7](design.md) et [contrat auth-jwt](../openapi/auth-jwt/auth-jwt-contract.md).

## Actifs

- Données de santé : mesures, seuils, alertes, identité des patients.
- Consentements et relations de suivi : ils décident qui lit quoi.
- Table `identite_authentification` : y écrire revient à accorder un accès.
- Jetons d'accès, clé de signature (chez l'émetteur), JWKS et configuration `AUTH_JWT_*`, identifiants PostgreSQL.

## Frontières de confiance

```mermaid
flowchart LR
  C["Montre, patient, soignant<br/>(non fiables)"] -->|"1. HTTP + Bearer"| A["API NestJS"]
  E["Émetteur des jetons<br/>(externe)"] -->|"jetons"| C
  A -->|"2. JWKS"| E
  A -->|"3. SQL"| D[("PostgreSQL")]
  O["Exploitation : .env, console, base"] -->|"4. configure"| A
```

1. Tout ce qui vient du client est non fiable ; l'identité vient seulement du jeton vérifié.
2. L'API fait confiance aux clés publiées par l'URL JWKS configurée.
3. La base fait autorité sur l'identité métier, le suivi et le consentement.
4. L'exploitant choisit `NODE_ENV`, qui change la source des clés.

## Chaîne de contrôle

Jeton vérifié, identité relue en base par `sub`, type et scope, puis objet et consentement (`features/auth-jwt/guards/auth-jwt.guard.ts:34-62`).
Les 13 routes métier déclarent le Guard et un scope (`test/unit/features/auth-jwt/route-scopes.spec.ts:33-57`, sous `backend/`). La sonde `GET /health/live` est publique.

## Menaces

**Statut des menaces traitées**, vérifié le 29/12/2026 par [security.int-spec.ts](../backend/test/integration/security.int-spec.ts) sur une base PostgreSQL réelle :

| Menace | OWASP | Statut |
|---|---|---|
| Jeton absent, forgé, `alg: none`, autre clé, expiré, autre audience ou émetteur | API2 | Traitée et testée (`401`) |
| `sub` sans identité ou identité supprimée | API2 | Traitée et testée (`401`) |
| Scope d’un autre rôle | API5 | Traitée et testée (`403`, 13 routes) |
| Objet d’autrui en lecture ou en écriture | API1 | Traitée et testée (`404`, base inchangée) |
| Listes élargies par un filtre | API1 | Traitée et testée |
| Accès après retrait du consentement | API1 | Traitée et testée (`404` à l’accès suivant) |

Les menaces marquées **non traitée** ci-dessous restent ouvertes.

### Usurpation (Spoofing), API2

- **Jeton forgé, `alg: none` ou HS256.** Signature, RS256 imposé, `iss`, `aud`, `exp` et `sub` exigés : `features/auth-jwt/services/jwt-verifier.service.ts:41-46`.
- **`sub` inconnu.** `401` : `features/auth-jwt/services/auth-identity.service.ts:36-39`.
- **JWKS intercepté.** HTTPS exigé seulement si `NODE_ENV=production` : `features/auth-jwt/config/auth-jwt.config.ts:59-63`. Hors production, HTTP est admis (choix de conception).
- **Jeton volé puis rejoué.** Aucune liaison au porteur ni durée maximale imposée par l'API : **non traitée** au-delà de `exp`. Supprimer la ligne d'identité coupe l'accès à la requête suivante (`auth-identity.service.ts:36`).

### Falsification (Tampering), API1, API3, API6

- **Montre écrivant pour un autre patient (BOLA).** Scope `montre` (`features/measurements/controllers/measurements.controller.ts:34-36`), puis `404` avant toute écriture si `patientId` diffère (`features/measurements/services/measurements.service.ts:61-64`).
- **Champs inattendus dans un corps (mass assignment).** DTO en liste blanche : `validation.pipe.ts:8-13`. Le `PATCH` des seuils est validé dans son Service.
- **Retrait de consentement pendant une écriture.** Consentement verrouillé dans la transaction (`features/caregivers/repositories/caregivers.repository.ts:31-51`), utilisé pour les seuils et l'acquittement.
- **Fausses mesures par une montre compromise.** Types et capacités bornés, mais aucune plausibilité physiologique ni contrôle de l'horodatage passé ou futur : **non traitée**.
- **Réservation d'un `batchId`.** La clé primaire est globale (`features/measurements/entities/measurement-batch.entity.ts:15-21`) et la chaîne est libre : une montre authentifiée qui devine l'identifiant d'une autre provoque un `409` et la perte de ce lot. **Non traitée** (risque théorique, dépend du format choisi par les montres).

### Répudiation

- **Nier une lecture, un acquittement, un changement de seuil ou un retrait.** Aucun journal d'audit associant l'auteur à l'action : **non traitée**. Les rejets de jeton, les erreurs, les notifications d’alerte et, en développement, les jetons de test sont journalisés. Le `401` d’un `sub` non associé, les `403` et les `404` d’objet ne laissent aucune trace : une tentative d’élévation passe inaperçue.

### Divulgation d'information, API1, API3, API8

- **Lecture d'un patient non suivi ou sans consentement (BOLA).** Suivi et consentement actif exigés ensemble (`features/consents/consent-validity.ts:52-62`), même `404` qu'un objet absent :
  - patients : `features/patients/repositories/patients.repository.ts:13-42` ;
  - mesures : `features/measurements/services/measurements.service.ts`, contrôle `hasAccessToPatient` avant lecture (lignes 110-116) ;
  - seuils : `features/thresholds/services/thresholds.service.ts:265-282`, seuil relu avec son `patientId` ;
  - alertes : `features/alerts/repositories/alerts.repository.ts:97-104` et `141-144`.
- **Consentement d'un autre patient.** Filtré par le patient du jeton : `features/consents/repositories/consents.repository.ts:31` et `45-48`.
- **Détails internes dans les erreurs ou les journaux.** Message unique, codes d'erreur sans jeton ni `sub` (`features/auth-jwt/utils/describe-error-for-log.ts:4-12`), `500` générique (`common/http/problem-details.filter.ts:84-98`).
- **Interception entre client et API.** Pas de TLS dans l'application ; Compose n'expose que `127.0.0.1` (`compose.yaml:20`). TLS à terminer en amont : **non traitée** dans ce dépôt.
- **Cache d'une réponse de santé.** Aucun `Cache-Control` : **non traitée**.

### Déni de service, API4

- **Rafale de requêtes ou de jetons invalides.** Aucune limitation de débit : **non traitée**. Chaque jeton refusé écrit une ligne de journal (`jwt-verifier.service.ts:76`).
- **`kid` aléatoires pour solliciter le JWKS.** Délai, temporisation et cache : `features/auth-jwt/config/auth-jwt-key-resolver.ts:24-28`.
- **Lot volumineux.** Pas de taille maximale de `measurements` ni de limite de corps configurée (seule la limite par défaut du framework) : **non traitée** explicitement. Reproduit le 29/12/2026 : un corps de 200 ko sans jeton donne `500` au lieu de `413`, avant le contrôle du jeton.

### Élévation de privilèges, API5 (BFLA)

- **Scope d'un autre rôle.** `403` si le scope ne correspond pas au type en base, ou pas à la route : `auth-identity.service.ts:40-45`.
- **Scopes cumulés.** Une seule valeur exacte acceptée : `jwt-verifier.service.ts:65-72`.
- **Route protégée sans scope déclaré.** Refus `500` : `auth-jwt.guard.ts:65-75`. Une nouvelle route **sans Guard** resterait publique : il n'y a pas de Guard global.
- **Jetons de développement en production.** Clés locales et amorçage limités à `NODE_ENV === 'development'` (`features/auth-jwt/config/auth-jwt.config.ts:16`), imports dynamiques ; l'image et Compose fixent `production` (`backend/Dockerfile:17`, `compose.yaml:9`).

## Mode développement

- La paire RS256 reste en mémoire (`features/auth-jwt/development/development-auth.provider.ts:23`) ; les jetons d'une heure des trois rôles sont affichés en console (`features/auth-jwt/services/development-auth-bootstrap.service.ts:36-40`). Qui lit ces journaux obtient ces accès.
- L'amorçage écrit des données et des identités `dev-*` dans la base configurée (`features/auth-jwt/development/development-identities.seed.ts:21-28` et `60-73`). Elles y restent ensuite.

## Risques résiduels et recommandations

Par priorité, avant une mise en production réelle :

1. **Audit des actions sensibles** : auteur, action, objet, date, sans donnée de santé.
2. **TLS en amont et limitation de débit** (proxy ou API), avec `Cache-Control: no-store` sur les données de santé.
3. **Compte PostgreSQL applicatif restreint** : Compose utilise le compte créé par l'image (`compose.yaml:31`), superutilisateur par défaut ; il peut donc écrire les identités.
4. **Durée de vie courte des jetons**, à exiger de l'émetteur.
5. **Bornes d'ingestion** : taille de lot, horodatage, `batchId` en UUID ou unique par patient (décision de contrat et de modèle).
6. **Base de développement séparée**, jamais partagée avec la production.
7. **Dépendances** : `npm audit --omit=dev` signale 6 vulnérabilités (1 critique, 2 hautes, 3 modérées : `cross-spawn`, `multer`, `typeorm` via `glob` et `minimatch`). Hypothèse de faible exposition (avis `cross-spawn` propre à Windows, aucune route d'envoi de fichier) à confirmer ; mettre à jour.

Autres limites acceptées : entre le contrôle d'accès et une lecture, un retrait simultané peut laisser passer une dernière réponse ; chiffrement au repos et sauvegardes ne sont pas couverts par le dépôt.

## Vérification et limites

- Tests unitaires `auth-jwt` exécutés le 29/12/2026 : 7 suites, 131 tests réussis.
- Recherche ciblée de clés privées et de jetons dans les fichiers suivis et non suivis : aucun résultat ; les `.env` sont ignorés par Git.
- Exécutés le 29/12/2026 : tests d’intégration (112 réussis, 173 `todo`), e2e (193) et [contrôles curl](../preuves/veillo-acces.sh) sur l’application démarrée (25 sur 25).
- Non vérifié : émetteur réel, test d'intrusion. Ce modèle ne garantit ni l'absence de vulnérabilité ni la conformité RGPD.
- À réviser si un second émetteur, une route ou un rôle est ajouté.
