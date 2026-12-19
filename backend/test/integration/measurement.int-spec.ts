import { describe, it } from '@jest/globals';

// Références : docs/design.md et openapi/measurements/measurements-contract.md.
// Utiliser PostgreSQL isolé et des données fictives.
// Préparer les patients, soignants, suivis, consentements et seuils.
// Réinitialiser les données entre les tests.
// L’autorisation de la montre sur le patient reste à définir.
// Les garanties entre stockage, évaluation et création des alertes restent à préciser.

describe('Measurements — intégration à développer', () => {
  describe('POST /measurements', () => {
    it.todo('accepte un lot de mesures valide');

    it.todo('associe chaque mesure au patient ciblé par patientId');

    it.todo(
      'persiste la fréquence cardiaque, la SpO2, les pas et l’horodatage',
    );

    it.todo('refuse un lot invalide selon le contrat OpenAPI');

    it.todo('renvoie 401 si l’authentification est absente ou invalide');

    it.todo('renvoie 403 si le rôle ou le scope est insuffisant');

    it.todo('évalue les mesures avec les seuils applicables du même patient');

    it.todo('crée une alerte ACTIVE lors du dépassement d’un seuil applicable');

    it.todo('permet à une mesure de déclencher plusieurs alertes');

    it.todo('associe chaque alerte à la mesure et au seuil concernés');
  });

  describe('GET /patients/{patientId}/measurements', () => {
    it.todo(
      'renvoie 200 pour un soignant autorisé qui suit le patient et possède un consentement valide',
    );

    it.todo('respecte les filtres et la pagination du contrat');

    it.todo('renvoie 404 pour un patient inexistant');

    it.todo('renvoie 404 si le soignant ne suit pas le patient');

    it.todo('renvoie 404 en absence de consentement valide');

    it.todo('renvoie 404 après le retrait du consentement');

    it.todo('renvoie 401 si l’authentification est absente ou invalide');

    it.todo('renvoie 403 si le rôle ou le scope est insuffisant');
  });
});
