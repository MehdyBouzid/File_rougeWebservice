# Contrats API — Patients

Le soignant retrouve les patients qu’il suit et consulte leurs informations. L’association `SUIVRE` définit ce périmètre ; être authentifié ne donne pas accès à tous les patients.

Les deux routes sont déclarées, mais restent fermées par défaut : le [Guard Patients](../../backend/src/features/patients/guards/patients-access.guard.ts) renvoie systématiquement `401` avec `WWW-Authenticate: Bearer`. JWT n’est pas encore raccordé. Le Repository filtre déjà par suivi et consentement actif.

Sources : [opérations patients](paths/patients.yaml), schémas `Patient` et `PatientPage` dans [schemas.yaml](components/schemas/schemas.yaml).

## Accès et format des échanges

Le scope soignant est requis. Un scope est une permission portée par le jeton ; il ne remplace pas le contrôle du suivi.

Les succès utilisent `application/json`. Les erreurs suivent `application/problem+json`, le format structuré [Problem Details](../../docs/api-review.md#règles-http-communes).

```text
soignant authentifié → scope soignant → suivi et consentement actif → patients accessibles
```

Les deux lectures exigent un consentement actif selon la [règle commune](../../docs/design.md#représentation-des-consentements). Son absence exclut le patient de la liste avant pagination et comptage, ou donne `404` pour le détail.

## Représentation commune Patient

Chaque patient de la liste et le détail utilisent les mêmes quatre champs : `patientId`, `nom`, `prenom` et `dateNaissance`. La [décision de conception](../../docs/design.md#représentation-des-patients) en précise la justification.

Le backend construit un DTO de sortie explicite, sans retourner l’Entity, les suivis, les consentements ou les mesures. Le schéma `Patient` exige les quatre propriétés et refuse les propriétés supplémentaires. Une propriété obligatoire doit être présente, même si sa valeur est `null`.

- `patientId` : chaîne UUID, jamais `null`.
- `nom` et `prenom` : chaînes de 100 caractères maximum ou `null`.
- `dateNaissance` : chaîne `YYYY-MM-DD` (format `date`) ou `null`.

Aucune longueur minimale des noms ni règle d’âge n’est imposée. Le format UUID s’applique uniquement à `Patient.patientId`, pas au schéma `Identifier` partagé ni à `batchId`.

## Lister ses patients

`GET /patients` renvoie les patients suivis : identifiant, nom, prénom, date de naissance et pagination.

```http
GET /patients?page=0&size=50 HTTP/1.1
Authorization: Bearer <jeton>
```

- `page` : entier à partir de `0`, défaut `0`.
- `size` : entier de `1` à `100`, défaut `50` ; sinon, `400`.

La collection ne contient jamais un patient non suivi. La réponse `PatientPage` suit la [pagination commune](../../docs/design.md#pagination-des-collections) et chaque élément de `items` suit `Patient`.

```json
{
  "items": [
    {
      "patientId": "22222222-2222-4222-8222-222222222222",
      "nom": "Martin",
      "prenom": "Camille",
      "dateNaissance": "1985-04-12"
    }
  ],
  "page": 0,
  "size": 50,
  "totalItems": 1,
  "totalPages": 1,
  "links": {
    "self": "/patients?page=0&size=50",
    "next": null,
    "prev": null
  }
}
```

Le filtrage des patients accessibles précède la pagination et le comptage. La liste est [triée](../../docs/design.md#tri-des-collections-paginées) par `nom`, puis `prenom`, puis `patientId`, en ordre croissant ; les valeurs `null` viennent en dernier. Aucun paramètre ne change cet ordre.

**Réponses prévues**

- `200` : liste paginée récupérée.
- `400` : pagination invalide.
- `401` : authentification absente ou invalide.
- `403` : rôle ou scope soignant insuffisant.

## Lire un patient

`GET /patients/{patientId}` reçoit l’identifiant dans le chemin et renvoie les informations du patient suivi.

```http
GET /patients/22222222-2222-4222-8222-222222222222 HTTP/1.1
Authorization: Bearer <jeton>
```

La réponse suit la représentation commune `Patient`. Le paramètre de chemin conserve son schéma partagé existant ; la contrainte UUID est définie sur l’identifiant de la réponse Patient.

**Réponses prévues**

- `200` : informations récupérées.
- `401` : authentification absente ou invalide.
- `403` : rôle ou scope soignant insuffisant.
- `404` : patient inexistant, non suivi ou sans consentement actif, sans distinguer les cas.

## Points à valider

- **Sécurité :** modalités [OAuth/JWT](../security/components/security.yaml).
