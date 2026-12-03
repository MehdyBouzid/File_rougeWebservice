# Soignant — Décision V1

Le soignant est une entité du modèle métier et un appelant authentifié. En V1, aucun besoin ne justifie d’exposer son profil complet : **pas de schéma de profil ni d’endpoint Soignant dédié**. Seule une [identité minimale](#identité-minimale-dans-les-consentements) apparaît dans les consentements.

## Son rôle dans Veillo

Trois associations du [MCD](../../docs/design.md#4-modélisation-des-données) expliquent sa présence :

- `SUIVRE` relie les soignants aux patients suivis.
- `CONCERNER` rattache un consentement à un soignant ; `DONNER` le rattache au patient.
- `RECEVOIR` relie les alertes à leurs destinataires : seuls les soignants qui suivent le patient et ont un consentement actif peuvent être sélectionnés.

Les [routes actuelles](../../docs/api.md) servent à consulter ou gérer les données des patients concernés. Elles peuvent référencer le soignant sans exposer son profil ni toutes ses relations.

## Identité minimale dans les consentements

`GET /patients/me/consents` imbrique dans chaque consentement un objet `soignant` limité à `soignantId`, `nom` et `prenom`, pour que le patient identifie la personne avant un retrait. Le [schéma `ConsentCaregiver`](../consents/components/schemas/schemas.yaml) refuse toute autre propriété.

Cette représentation imbriquée **n’est pas une exposition complète du profil** : l’e-mail, la spécialité et les autres relations restent masqués, et aucune route ne permet de consulter un soignant. La [conception](../../docs/design.md#représentation-des-consentements) en donne la justification.

## Ce que le backend doit vérifier

Même sans endpoint dédié, chaque accès concerné doit identifier le soignant et vérifier ses droits :

```text
jeton absent ou invalide → 401
rôle ou scope insuffisant → 403
patient inexistant ou non suivi → 404
consentement requis mais absent ou retiré → 404
```

Le consentement est explicitement requis pour les mesures et le détail d’une alerte. Son périmètre reste à harmoniser sur les autres opérations : voir la [revue HTTP](../../docs/api-review.md) et la [décision ouverte](../../docs/design.md#périmètre-du-contrôle-du-consentement).

Le lien entre l’identité OAuth et `SOIGNANT` reste à définir. Le Service Soignants porte le contrôle de suivi et de consentement actif utilisé par la consultation des mesures et la sélection des destinataires d’alertes ; les routes restent fermées jusqu’au raccordement de l’identité authentifiée. Voir l’[état du backend](../../backend/README.md).

## Si un profil devient nécessaire

Un contrat de profil pourra être ajouté si une fonctionnalité validée exige davantage que l’identité minimale. Les champs et le format seront alors définis selon le besoin, en limitant les données renvoyées.
