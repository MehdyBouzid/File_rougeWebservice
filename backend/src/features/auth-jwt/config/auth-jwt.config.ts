/**
 * Paramètres de vérification des jetons, lus et validés à la construction.
 * Une variable absente ou non conforme lève une erreur qui la nomme sans reprendre sa valeur.
 */
export class AuthJwtConfig {
  readonly issuer: string;
  readonly audience: string;
  readonly jwksUrl: URL;

  constructor(environment: NodeJS.ProcessEnv) {
    this.issuer = this.readClaimValue(environment, 'AUTH_JWT_ISSUER');
    this.audience = this.readClaimValue(environment, 'AUTH_JWT_AUDIENCE');
    this.jwksUrl = this.readJwksUrl(environment);
  }

  /** Lit une variable obligatoire et refuse son absence ou une valeur blanche. */
  private readRequiredVariable(
    environment: NodeJS.ProcessEnv,
    variableName: string,
  ): string {
    const variableValue = environment[variableName];
    if (variableValue === undefined || variableValue.trim() === '') {
      throw new Error(`Variable requise : ${variableName}`);
    }
    return variableValue;
  }

  /** Lit une valeur comparée telle quelle à un claim : un espace au bord est refusé, jamais corrigé. */
  private readClaimValue(
    environment: NodeJS.ProcessEnv,
    variableName: string,
  ): string {
    const claimValue = this.readRequiredVariable(environment, variableName);
    if (claimValue !== claimValue.trim()) {
      throw new Error(
        `${variableName} ne doit pas commencer ni finir par un espace.`,
      );
    }
    return claimValue;
  }

  /** Lit l'adresse des clés publiques : http ou https, et https seul quand NODE_ENV vaut production. */
  private readJwksUrl(environment: NodeJS.ProcessEnv): URL {
    const jwksUrlText = this.readRequiredVariable(
      environment,
      'AUTH_JWT_JWKS_URL',
    );
    if (!URL.canParse(jwksUrlText)) {
      throw new Error('AUTH_JWT_JWKS_URL doit être une URL valide.');
    }
    const jwksUrl = new URL(jwksUrlText);
    if (jwksUrl.protocol !== 'http:' && jwksUrl.protocol !== 'https:') {
      throw new Error('AUTH_JWT_JWKS_URL doit utiliser http ou https.');
    }
    const isProduction = environment.NODE_ENV === 'production';
    if (isProduction && jwksUrl.protocol !== 'https:') {
      throw new Error('AUTH_JWT_JWKS_URL doit utiliser https en production.');
    }
    return jwksUrl;
  }
}
