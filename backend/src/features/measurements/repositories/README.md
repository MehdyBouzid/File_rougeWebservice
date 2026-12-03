# Mesures — Accès aux données

Le [Repository](measurements.repository.ts) porte les requêtes de la ressource, avec TypeORM. Le [Service](../services/measurements.service.ts) ne contient pas de SQL : il applique les règles métier et pilote les transactions.

Voir les [responsabilités des couches](../../../../architecture-backend.md#modules-et-couches) et le [contrat Mesures](../../../../../openapi/measurements/measurements-contract.md).
