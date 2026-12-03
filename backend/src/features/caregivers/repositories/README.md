# Soignants — Accès aux données

Le [Repository](caregivers.repository.ts) porte les requêtes de la ressource, avec TypeORM. Le [Service](../services/caregivers.service.ts) ne contient pas de SQL : il applique les règles métier et pilote les transactions.

Voir les [responsabilités des couches](../../../../architecture-backend.md#modules-et-couches) et le [contrat Soignants](../../../../../openapi/caregivers/caregivers-contract.md).
