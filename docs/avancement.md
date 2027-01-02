# Avancement

## Reprise

Mode : hybride (défaut ; la réécritures de `auth-jwt` du 29/12/2026 ont été menées en direct, à la demande).

- **Dernier objectif :** mise en conformité de `caregivers`, `consents`, `measurements`, `patients`, `thresholds`. **Terminé le 02/01**, non commité, comportement inchangé : 474 unitaires, 203 E2E (après suppression des Guards morts), 115 intégration (173 `todo`), 11 infrastructure ; lint en échec hors features (préexistant).
- **Ouvert par la revue :** concurrence non testée sur PostgreSQL ; `batchId` unique pour toute la base ; `Location` de `POST /measurements` vers une route absente ; `AlertsAccessGuard` sans consommateur (les quatre autres anciens Guards sont supprimés) ; `lockActiveConsent` décide dans le Repository ([architecture](../backend/architecture-backend.md)).
- **Objectif TP8 :** validation finale. **État : suspendu** (deux blocages).
- **Décisions conservées :** statuts, challenges, ordre des contrôles et RS256 inchangés ([design.md, section 7](design.md#7-sécurité)).
- **Fait le 29/12 :** intégration sur PostgreSQL réel (112 réussis, 173 `todo`), 487 unitaires, 193 E2E, 11 infrastructure, 25 contrôles curl sur 25 ; CI adaptée (non exécutée à distance).
- **Blocage 1 :** job Schemathesis `soignant` en échec, [arbitrage contrat / contrôle](../openapi/schemathesis/schemathesis.md#place-dans-la-ci).
- **Blocage 2 :** partie B, cible vulnérable et inventaire du TP S7 absents.
- **Fait le 01/01/2027 :** `auth-jwt` réécrit en Resource Server strict ([architecture](../backend/src/features/auth-jwt/auth-jwt-architecture.md), à jour). 125 unitaires `auth-jwt`, 3 intégration `auth-jwt` et 76 avec l'intégration sécurité réussis ; les totaux du 29/12 sont antérieurs.
- **Ajouté ensuite :** `compose.dev.yaml` (API, PostgreSQL, migrations et émetteur de test), vérifié sur une base jetable. L’énoncé officiel du TP8 reste introuvable.
- **Ajouté le 02/01 :** Swagger UI sur `/docs` en développement ([usage](../backend/README.md#tester-lapi-avec-swagger-ui)).
- **Reste à harmoniser :** `README.md` et `backend/README.md` (hors commandes de démarrage), `docs/threat-model.md`.
- **À trancher :** `backend/src/app.factory.ts` sans consommateur, à supprimer ; corps trop gros en `500` au lieu de `413`.
- **Commit prévu par le TP :** `feat(s08): …`, à faire par Mehdy, fichiers non suivis compris.
- **Références :** [tests d’intégration](tests/integration-testing.md#exécuter-les-tests), [preuves](../preuves/veillo-acces.sh).
