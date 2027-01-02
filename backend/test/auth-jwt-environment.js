// Configuration JWT fictive des tests e2e et d'intégration : aucune clé ni émetteur réel.
process.env.AUTH_JWT_ISSUER = 'https://issuer.example.test';
process.env.AUTH_JWT_AUDIENCE = 'veillo-api';
process.env.AUTH_JWT_JWKS_URL =
  'https://issuer.example.test/.well-known/jwks.json';
