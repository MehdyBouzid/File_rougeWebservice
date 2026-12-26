# Contrats API — Consentements

Un consentement représente l’accord d’un patient pour l’accès d’un soignant à ses données. Le patient peut consulter ses accords et en retirer un pour bloquer les accès futurs concernés.

Le Service implémente la liste et le retrait transactionnel. État des routes : [Routes et traitements présents](../../backend/README.md#routes-et-traitements-présents).

Sources : [opérations consentements](paths/consents.yaml), schémas `ConsentList`, `Consent` et `ConsentCaregiver` dans [schemas.yaml](components/schemas/schemas.yaml) et [décision de conception](../../docs/design.md#représentation-des-consentements).

## Qui peut agir ?

Le patient doit être authentifié avec le scope patient. Dans l’URL, `me` désigne le patient identifié par son jeton : aucun `patientId` n’est transmis.

La liste ne contient jamais les consentements d’un autre patient. Un retrait sur un consentement d’autrui donne `404`, comme pour un identifiant inexistant.

## Consulter ses consentements

`GET /patients/me/consents` ne reçoit aucun paramètre ni corps de requête.

```http
GET /patients/me/consents HTTP/1.1
Authorization: Bearer <jeton>
```

La réponse est un objet `{ "items": [...] }`, sans pagination. Chaque élément contient les cinq propriétés `consentId`, `soignant`, `dateDebut`, `dateFin` et `etat`, toutes obligatoires.

**L’objet `soignant`** contient uniquement `soignantId`, `nom` et `prenom`. Les trois sont obligatoires ; `nom` et `prenom` acceptent `null`.

```json
{
  "soignantId": "soignant-001",
  "nom": "Durand",
  "prenom": "Alex"
}
```

Cette identité minimale permet au patient de reconnaître la personne avant un retrait.

Elle n’expose pas le [profil du soignant](../caregivers/caregivers-contract.md#identité-minimale-dans-les-consentements) : ni e-mail, ni spécialité, ni autres relations.

`dateDebut` et `dateFin` sont des chaînes ISO 8601 UTC ou `null`. `etat` est calculé : `ACTIF` si le début est renseigné et atteint, et si la fin est absente ou strictement future ; `INACTIF` sinon.

```json
{
  "items": [
    {
      "consentId": "33333333-3333-4333-8333-333333333333",
      "soignant": {
        "soignantId": "11111111-1111-4111-8111-111111111111",
        "nom": "Durand",
        "prenom": "Alex"
      },
      "dateDebut": "2026-11-01T10:00:00.000Z",
      "dateFin": null,
      "etat": "ACTIF"
    }
  ]
}
```

L’exemple suppose une consultation après la date de début. Les dates stockées sans fuseau suivent la convention UTC.

La [décision de conception](../../docs/design.md#représentation-des-consentements) fixe ces règles ; `INACTIF` ne permet pas de distinguer expiration et retrait.

**Réponses prévues**

- `200` : consentements récupérés en `application/json`.
- `401` : authentification absente ou invalide.
- `403` : rôle ou scope patient insuffisant, par exemple avec un jeton de montre ou de soignant.

## Retirer un consentement

`DELETE /patients/me/consents/{consentId}` reçoit l’identifiant dans le chemin, sans corps de requête.

```http
DELETE /patients/me/consents/consent-001 HTTP/1.1
Authorization: Bearer <jeton>
```

```http
HTTP/1.1 204 No Content
```

```text
retrait → accès futurs concernés bloqués
        → consentement, trace du retrait et historique des données conservés
```

Retirer un accord ne supprime ni le consentement ni les mesures. Cette conservation ne définit pas un historique complet des renouvellements et retraits successifs. Le retrait fixe `dateFin` à l’instant courant UTC si elle est absente ou future.

Si elle est déjà passée ou égale à maintenant, elle est conservée et la réponse reste `204`. La lecture et la mise à jour sont protégées par un verrou dans une même transaction.

**Réponses prévues**

- `204` : retrait enregistré, sans corps.
- `401` : authentification absente ou invalide.
- `403` : rôle ou scope patient insuffisant.
- `404` : consentement inexistant ou appartenant à un autre patient, sans distinction.

Les erreurs utilisent `application/problem+json` ; voir la [revue HTTP](../../docs/api-review.md).

## Points à valider

- Format contractuel des identifiants : le schéma `Identifier` partagé reste inchangé.
- Renouvellement d’un consentement et multiplicité pour un même soignant.
- Fournisseur et flux OAuth, selon la [définition de sécurité](../auth-jwt/components/security.yaml). Le lien avec le patient suit l’[identité d’authentification](../../docs/design.md#identité-dauthentification).
