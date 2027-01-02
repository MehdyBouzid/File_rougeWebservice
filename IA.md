# Usage de l’IA

Nous utilisons l’IA pour mieux comprendre les notions du cours, confronter nos choix et améliorer les documents de Veillo. Elle nous accompagne dans le travail ; les décisions restent celles de l’équipe.

## Outils utilisés

- **Claude**
- **Claude Code**
- **Codex**
- **GitHub Copilot**

Cette liste pourra être complétée si d’autres outils sont utilisés par les membres du groupe.

## Apprentissage

Nous demandons à l’IA d’expliquer des notions techniques, de clarifier les concepts que nous comprenons mal et de nous aider à comprendre le fonctionnement des technologies utilisées.

## Conception

Nous lui soumettons notre MCD et nos raisonnements pour obtenir une relecture critique. Cela nous aide à :

- vérifier la cohérence des entités, des associations et des cardinalités ;
- repérer des incohérences ou des règles métier oubliées ;
- discuter les avantages et les limites de nos choix de modélisation ;
- examiner si le modèle convient à la future base de données et à l’API.

Ses remarques nous permettent de confronter notre raisonnement. Elles ne prouvent pas que le MCD est correct et ne remplacent pas notre validation du modèle.

Ce travail porte sur la conception, pas sur une base de données ou une API métier déjà développées.

## Documentation

L’IA nous aide à rédiger et à structurer le [README](README.md), la [conception](docs/design.md), les [exercices HTTP](docs/http.md) et l’[architecture des contrats](openapi/architecture-api.md).

Nous l’utilisons pour reformuler les informations que nous avons déjà, mieux les organiser et améliorer la clarté et la cohérence des documents.

Codex a participé aux relectures, au nettoyage rédactionnel et à l’organisation documentaire.

Il a réorganisé les sources OpenAPI selon l’architecture validée, déplacé les guides par ressource puis renommé ceux-ci en `<ressource>-contract.md`. Les références et liens ont été actualisés.

La comparaison du contrat assemblé et les validations des outils sont distinguées des tests du backend métier.

Les déclarations d’assistance, décisions ouvertes et preuves utiles sont conservées ; une reformulation ne vaut ni validation métier ni preuve de test.

## Développement

### Initialisation et TP1

Claude Code a été utilisé pour :

- installer et initialiser le backend NestJS, sans code métier ;
- organiser les dossiers du projet ;
- vérifier les outils et l’environnement du TP1 ;
- exécuter les commandes curl de l’exploration HTTP ;
- créer la collection Bruno dans `bruno/` et le `.gitignore` à la racine.

### Préparation du backend

L’IA a été utilisée pour préparer la structure technique du backend NestJS : création des modules, organisation des dossiers, configuration des dépendances et installation de TypeORM.

Elle a également aidé à automatiser certaines configurations et à ajouter des commentaires pédagogiques pour faciliter la compréhension du code.

**La conception des fonctionnalités, la logique métier et leur implémentation restent à la charge des développeurs.**

### Simulateur IoT

GitHub Copilot a été utilisé pour créer le simulateur autonome de montres connectées dans `backend/scripts/simulate-iot.mjs`, ses tests et la documentation associée.

Le script utilise Node.js, déjà prévu par le projet, et produit des lots fictifs conformes au contrat `POST /measurements` : identifiant du patient, identifiant unique du lot, fréquence cardiaque, SpO₂ et nombre de pas.

Il prend en charge un envoi unique ou un envoi périodique vers l’API.

Les mesures sont aléatoires mais restent dans des bornes cohérentes pour rester compatibles avec les exemples du contrat.

Cette génération ne remplace pas une montre réelle, n’accède pas directement à PostgreSQL et ne définit pas les règles métier du backend.

Le script et les tests ont été relus par Egor. Les choix d’intégration, les paramètres de simulation et leur éventuelle évolution restent validés par l’équipe.

### Migrations et vérifications techniques

Codex a aidé à traduire le MPD fourni en SQL dans les migrations Patients, Seuils et Consentements, sans générer les Entities métier.

Il a exécuté la migration Seuils seule, puis vérifié la table et son historique dans PostgreSQL ; Consentements est restée bloquée par l’absence de Soignant lors de ce contrôle.

Cette assistance technique ne remplace pas la relecture du SQL ni les tests métier. Les vérifications et résultats doivent être distingués des fonctionnalités simplement préparées.

### Validation contractuelle des réponses

Codex a branché `express-openapi-validator` sur le bundle OpenAPI, avec la configuration native validée par Mehdy. La validation des requêtes et de la sécurité reste désactivée ; les DTO, le ValidationPipe, les filtres et les règles métier sont conservés.

Des tests HTTP techniques vérifient le comportement du branchement sans implémenter les fonctionnalités de l’équipe.

Le premier essai a exécuté 16 tests ciblés et la suite existante, puis vérifié le branchement dans un conteneur temporaire sans accès PostgreSQL.

Ces contrôles ne garantissent ni les headers sortants, ni l’ordre des contrôles métier, ni les autorisations.

### Organisation des tests

Codex a centralisé les tests dans `backend/test/`, adapté les imports, les configurations et les commandes, puis actualisé les liens documentaires.

Les assertions et les règles métier sont conservées ; le contrôle PostgreSQL reste séparé des suites standards.

### Authentification et autorisation (TP8)

Claude Code, à la demande de Mehdy, a finalisé la feature `auth-jwt` : vérification des jetons, résolution de l’identité, raccordement du Guard aux routes métier, contrôle du patient de la montre à l’ingestion, tests unitaires et e2e, modèle de menaces et documentation.

Ses agents ont rejoué des scénarios HTTP sur l’application démarrée avec un PostgreSQL jetable et relu le code.

Il a ensuite écrit les tests d’intégration avec PostgreSQL réel (jetons de test, deux mondes fictifs, refus `401`, `403`, `404`), adapté les tests de contrat existants, le job Schemathesis et la CI, préparé les contrôles curl de `preuves/`, et corrigé la validation des dates RFC 3339 antérieures à l’an 100.

**Part du travail sur le TP8 :** le code, les tests et la documentation listés ici ont été produits par l’IA ; les choix de conception et de sécurité ont été validés par Mehdy. Ces vérifications ne remplacent pas la relecture par l’équipe.

## Vérification et responsabilité

Les réponses de l’IA peuvent contenir des erreurs. Nous les relisons et les vérifions, et nous ne retenons une proposition que si nous l’avons comprise.

Les choix techniques, le MCD et les décisions métier restent sous la responsabilité de l’équipe. Les consignes et les documents officiels du formateur restent notre référence.
