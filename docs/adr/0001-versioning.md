# ADR 0001 — Versionnement de l’API

- **Statut :** accepté
- **Date :** 2026-12-03

## Contexte

L’API Veillo est consommée par deux types de clients :

- le simulateur IoT, qui envoie un lot de mesures par minute ;
- une application mobile externe, utilisée par les patients et les soignants. Elle n’est pas développée par l’équipe.

Le simulateur est contrôlable par l’équipe du projet. En revanche, la cadence de mise à jour de l’application mobile n’est pas définie. Pour la décision, nous considérons qu’un client mobile peut rester installé sans être mis à jour immédiatement. Il faut donc pouvoir faire évoluer l’API sans casser les clients qui utilisent déjà la V1.

L’évolution V2 du cache rend notamment `If-Match` obligatoire dans le contrat du PATCH d’un seuil. Les routes de la V1 ne doivent pas changer.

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

Les contrats sont maintenus séparément : `openapi/openapi.yaml` pour la V1 et `openapi/openapi-v2.yaml` pour la V2. Dans cette évolution, le PATCH V2 d’un seuil exige `If-Match`, contrairement à la déclaration facultative de la V1.

## Conséquences

### Cache

- Les URI V1 et V2 sont distinctes et constituent des entrées distinctes pour les caches HTTP.
- `ETag`, `If-None-Match` et `If-Match` restent des mécanismes HTTP par ressource ; ils ne remplacent pas le versionnement de l’API.
- Un ETag fort doit valider la représentation renvoyée par la version concernée. Le client renvoie l’ETag obtenu sur cette même ressource ; il ne doit pas le traiter comme un numéro de version.
- La politique `Cache-Control` reste à définir séparément, en tenant compte des données de santé et du retrait de consentement.

### Documentation et validation

- Les contrats V1 et V2, leurs bundles et leurs exemples doivent rester identifiables séparément.
- Les changements cassants de V2 sont documentés et justifiés dans le [rapport oasdiff V1/V2](../oasdiff-v1-v2.md). Ce rapport décrit la rupture initiale ; il ne remplace pas le contrôle de compatibilité de la V2.
- Le lint OpenAPI s’exécute sur les deux contrats. Pour les évolutions ultérieures, oasdiff compare la V2 proposée à la V2 de la branche par défaut, et non à la V1.
- Les tests doivent couvrir les routes de chaque version et les préconditions de cache, en particulier le comportement de `If-Match` dans les contrats V1 et V2.

### Arrêt de la V1

La V1 est dépréciée à compter du **3 décembre 2026 à 00:00 UTC** et son arrêt est fixé au **3 juin 2027 à 00:00 UTC**, soit une période de transition de six mois. Chaque réponse d’une opération V1 annonce ces dates et la route V2 correspondante :

- `Deprecation: @1796256000` (date au format Unix défini par la RFC 9745) ;
- `Sunset: Thu, 03 Jun 2027 00:00:00 GMT` (date HTTP définie par la RFC 8594) ;
- `Link: </v2{chemin-et-requête}>; rel="successor-version"`.

Avant le retrait, l’équipe devra recenser les consommateurs et vérifier que les clients concernés ont migré ou qu’une exception a été décidée. Le préfixe `/v2` ne signifie pas, à lui seul, que la V1 est arrêtée avant cette date.
