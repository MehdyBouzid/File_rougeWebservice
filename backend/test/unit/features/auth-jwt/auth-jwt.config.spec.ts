import { AuthJwtConfig } from '../../../../src/features/auth-jwt/config/auth-jwt.config';

describe('Configuration JWT', () => {
  const variableNames = [
    'AUTH_JWT_ISSUER',
    'AUTH_JWT_AUDIENCE',
    'AUTH_JWT_JWKS_URL',
  ];

  const validValues: NodeJS.ProcessEnv = {
    AUTH_JWT_ISSUER: 'https://issuer.test',
    AUTH_JWT_AUDIENCE: 'api-test',
    AUTH_JWT_JWKS_URL: 'https://issuer.test/.well-known/jwks.json',
  };

  /**
   * Construit un environnement valide, puis remplace la variable demandée par la valeur donnée.
   * Sans valeur (undefined), la variable est retirée de l'environnement.
   */
  function buildEnvironmentWith(
    variableName: string,
    variableValue: string | undefined,
  ): NodeJS.ProcessEnv {
    const environment: NodeJS.ProcessEnv = {};
    for (const name of variableNames) {
      environment[name] = validValues[name];
    }

    if (variableValue === undefined) {
      delete environment[variableName];
    } else {
      environment[variableName] = variableValue;
    }
    return environment;
  }

  it('expose l’émetteur, l’audience et l’URL du JWKS', () => {
    const config = new AuthJwtConfig(validValues);

    expect(config.issuer).toBe('https://issuer.test');
    expect(config.audience).toBe('api-test');
    expect(config.jwksUrl).toBeInstanceOf(URL);
    expect(config.jwksUrl.href).toBe(
      'https://issuer.test/.well-known/jwks.json',
    );
  });

  it.each(variableNames)('refuse la variable absente %s', (key) => {
    const incompleteEnvironment = buildEnvironmentWith(key, undefined);

    expect(() => new AuthJwtConfig(incompleteEnvironment)).toThrow(
      `Variable requise : ${key}`,
    );
  });

  it.each(variableNames)('refuse la variable vide %s', (key) => {
    const emptyValueEnvironment = buildEnvironmentWith(key, '');

    expect(() => new AuthJwtConfig(emptyValueEnvironment)).toThrow(
      `Variable requise : ${key}`,
    );
  });

  it.each(variableNames)(
    'refuse la variable contenant uniquement des espaces %s',
    (key) => {
      const blankValueEnvironment = buildEnvironmentWith(key, '   ');

      expect(() => new AuthJwtConfig(blankValueEnvironment)).toThrow(
        `Variable requise : ${key}`,
      );
    },
  );

  it('refuse une URL JWKS invalide sans l’afficher', () => {
    const invalidUrl = 'pas-une-url';
    const invalidUrlEnvironment = buildEnvironmentWith(
      'AUTH_JWT_JWKS_URL',
      invalidUrl,
    );

    expect(() => new AuthJwtConfig(invalidUrlEnvironment)).toThrow(
      'AUTH_JWT_JWKS_URL doit être une URL valide.',
    );
    expect(() => new AuthJwtConfig(invalidUrlEnvironment)).not.toThrow(
      invalidUrl,
    );
  });

  it.each(['ftp://issuer.test/jwks.json', 'file:///tmp/jwks.json'])(
    'refuse le protocole non http ou https %s',
    (jwksUrl) => {
      const unsupportedProtocolEnvironment = buildEnvironmentWith(
        'AUTH_JWT_JWKS_URL',
        jwksUrl,
      );

      expect(() => new AuthJwtConfig(unsupportedProtocolEnvironment)).toThrow(
        'AUTH_JWT_JWKS_URL doit utiliser http ou https.',
      );
    },
  );

  it.each(['development', 'test', undefined])(
    'accepte une URL JWKS en http quand NODE_ENV vaut %s',
    (nodeEnvironment) => {
      const httpUrl = 'http://localhost:4000/.well-known/jwks.json';
      const httpUrlEnvironment = buildEnvironmentWith(
        'AUTH_JWT_JWKS_URL',
        httpUrl,
      );
      if (nodeEnvironment !== undefined) {
        httpUrlEnvironment.NODE_ENV = nodeEnvironment;
      }

      const config = new AuthJwtConfig(httpUrlEnvironment);

      expect(config.jwksUrl.href).toBe(httpUrl);
    },
  );

  it('accepte une URL JWKS en https en production', () => {
    const productionEnvironment = buildEnvironmentWith(
      'AUTH_JWT_ISSUER',
      'https://issuer.test',
    );
    productionEnvironment.NODE_ENV = 'production';

    const config = new AuthJwtConfig(productionEnvironment);

    expect(config.jwksUrl.protocol).toBe('https:');
  });

  it('refuse une URL JWKS en http en production sans l’afficher', () => {
    const httpUrl = 'http://secret-host.test/.well-known/jwks.json';
    const productionEnvironment = buildEnvironmentWith(
      'AUTH_JWT_JWKS_URL',
      httpUrl,
    );
    productionEnvironment.NODE_ENV = 'production';

    expect(() => new AuthJwtConfig(productionEnvironment)).toThrow(
      'AUTH_JWT_JWKS_URL doit utiliser https en production.',
    );
    expect(() => new AuthJwtConfig(productionEnvironment)).not.toThrow(
      'secret-host.test',
    );
  });

  it.each([
    ['AUTH_JWT_ISSUER', ' https://issuer.test'],
    ['AUTH_JWT_ISSUER', 'https://issuer.test '],
    ['AUTH_JWT_AUDIENCE', ' api-test'],
    ['AUTH_JWT_AUDIENCE', 'api-test '],
  ])(
    'refuse %s avec un espace au début ou à la fin sans afficher la valeur',
    (key, valueWithEdgeSpace) => {
      const edgeSpaceEnvironment = buildEnvironmentWith(
        key,
        valueWithEdgeSpace,
      );

      expect(() => new AuthJwtConfig(edgeSpaceEnvironment)).toThrow(
        `${key} ne doit pas commencer ni finir par un espace.`,
      );
      expect(() => new AuthJwtConfig(edgeSpaceEnvironment)).not.toThrow(
        valueWithEdgeSpace,
      );
    },
  );
});
