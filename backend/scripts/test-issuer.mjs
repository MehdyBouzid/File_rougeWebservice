// Émetteur de jetons de test, extérieur à l'API : il publie son JWKS sur AUTH_JWT_JWKS_URL et affiche
// un jeton d'une heure par scope. La paire RS256 reste en mémoire et disparaît à l'arrêt.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { TEST_IDENTITIES } from './test-identities.mjs';

const SIGNATURE_ALGORITHM = 'RS256';
const TOKEN_LIFETIME = '1h';
const LOCAL_HOSTNAMES = ['127.0.0.1', 'localhost'];

class TestIssuer {
  /** Reprend les variables lues par l'API, pour que les jetons et le JWKS lui correspondent. */
  constructor(environment) {
    this.issuer = this.readRequiredVariable(environment, 'AUTH_JWT_ISSUER');
    this.audience = this.readRequiredVariable(environment, 'AUTH_JWT_AUDIENCE');
    this.jwksUrl = this.readLocalJwksUrl(environment);
    // Identifiant neuf à chaque lancement : l'API recharge alors le JWKS au lieu de garder l'ancienne clé.
    this.keyId = randomUUID();
  }

  /** Lit une variable obligatoire et nomme celle qui manque. */
  readRequiredVariable(environment, variableName) {
    const variableValue = environment[variableName];
    if (variableValue === undefined || variableValue.trim() === '') {
      throw new Error(`Variable requise : ${variableName}`);
    }
    return variableValue;
  }

  /** Lit l'adresse à servir, limitée à la machine locale et à un port explicite. */
  readLocalJwksUrl(environment) {
    const jwksUrlText = this.readRequiredVariable(
      environment,
      'AUTH_JWT_JWKS_URL',
    );
    if (!URL.canParse(jwksUrlText)) {
      throw new Error('AUTH_JWT_JWKS_URL doit être une URL valide.');
    }
    const jwksUrl = new URL(jwksUrlText);
    const isLocalHttp =
      jwksUrl.protocol === 'http:' &&
      LOCAL_HOSTNAMES.includes(jwksUrl.hostname) &&
      jwksUrl.port !== '';
    if (!isLocalHttp) {
      throw new Error(
        'AUTH_JWT_JWKS_URL doit être de la forme http://127.0.0.1:<port>/<chemin>.',
      );
    }
    return jwksUrl;
  }

  /** Génère la paire, publie la clé publique puis affiche les jetons de test. */
  async start() {
    const keyPair = await generateKeyPair(SIGNATURE_ALGORITHM);
    const publicJwk = await exportJWK(keyPair.publicKey);
    publicJwk.kid = this.keyId;
    publicJwk.alg = SIGNATURE_ALGORITHM;
    publicJwk.use = 'sig';

    const tokenLines = [];
    for (const identity of TEST_IDENTITIES) {
      const token = await this.signToken(identity, keyPair.privateKey);
      tokenLines.push(`TEST TOKEN ${identity.scope}: ${token}`);
    }

    await this.publishKeys({ keys: [publicJwk] });
    console.log(`JWKS de test publié sur ${this.jwksUrl.href}`);
    for (const tokenLine of tokenLines) {
      console.log(tokenLine);
    }
  }

  /** Signe le jeton d'une identité de test avec l'émetteur et l'audience attendus par l'API. */
  signToken(identity, privateKey) {
    return new SignJWT({ scope: identity.scope })
      .setProtectedHeader({ alg: SIGNATURE_ALGORITHM, kid: this.keyId })
      .setSubject(identity.sub)
      .setIssuer(this.issuer)
      .setAudience(this.audience)
      .setIssuedAt()
      .setExpirationTime(TOKEN_LIFETIME)
      .sign(privateKey);
  }

  /** Sert le JWKS à l'adresse configurée et rien d'autre. */
  publishKeys(keySet) {
    const server = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== this.jwksUrl.pathname) {
        response.statusCode = 404;
        response.end();
        return;
      }
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(keySet));
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(Number(this.jwksUrl.port), this.jwksUrl.hostname, resolve);
    });
  }
}

try {
  const testIssuer = new TestIssuer(process.env);
  await testIssuer.start();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
