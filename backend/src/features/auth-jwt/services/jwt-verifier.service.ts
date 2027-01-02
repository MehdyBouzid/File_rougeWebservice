import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { jwtVerify } from 'jose';
import type { JWTPayload, JWTVerifyGetKey } from 'jose';
import { AuthJwtConfig } from '../config/auth-jwt.config';
import { INVALID_TOKEN_MESSAGE } from '../constants/auth-jwt.errors';
import { AUTH_JWT_KEY_RESOLVER } from '../constants/auth-jwt.tokens';
import { AUTH_SCOPES } from '../constants/auth-scope';
import type { AuthScope } from '../constants/auth-scope';
import { describeErrorForLog } from '../utils/describe-error-for-log';

// Seul algorithme accepté : le serveur l'impose, le jeton ne le choisit pas.
const SIGNATURE_ALGORITHM = 'RS256';

// Informations d'un jeton vérifié utiles à la suite du contrôle d'accès.
interface VerifiedToken {
  subject: string;
  scope: AuthScope;
}

@Injectable()
export class JwtVerifierService {
  private readonly logger = new Logger(JwtVerifierService.name);

  constructor(
    private readonly config: AuthJwtConfig,
    @Inject(AUTH_JWT_KEY_RESOLVER)
    private readonly keyResolver: JWTVerifyGetKey,
  ) {}

  /** Vérifie un jeton et retourne son sub et son scope ; tout refus lève le même 401. */
  async verifyToken(token: string): Promise<VerifiedToken> {
    const payload = await this.verifySignedClaims(token);
    const subject = this.readSubject(payload);
    const scope = this.readScope(payload);
    return { subject: subject, scope: scope };
  }

  /**
   * Contrôle la signature, l'algorithme, l'émetteur, l'audience et les dates du jeton.
   * Tout échec, JWKS inaccessible compris, devient un 401 : un jeton ne produit jamais de 500.
   */
  private async verifySignedClaims(token: string): Promise<JWTPayload> {
    try {
      // Les options issuer et audience rendent déjà les claims iss et aud obligatoires.
      const verification = await jwtVerify(token, this.keyResolver, {
        issuer: this.config.issuer,
        audience: this.config.audience,
        algorithms: [SIGNATURE_ALGORITHM],
        requiredClaims: ['exp', 'sub'],
      });
      return verification.payload;
    } catch (error) {
      throw this.rejectToken(describeErrorForLog(error));
    }
  }

  /** Extrait le sub textuel non vide, dont jose exige la présence sans contrôler le type. */
  private readSubject(payload: JWTPayload): string {
    const subject: unknown = payload.sub;
    if (typeof subject !== 'string' || subject.trim() === '') {
      throw this.rejectToken('sub invalide');
    }
    return subject;
  }

  /** Extrait le scope strictement égal à l'une des valeurs connues ; toute autre forme est refusée. */
  private readScope(payload: JWTPayload): AuthScope {
    for (const knownScope of AUTH_SCOPES) {
      if (payload.scope === knownScope) {
        return knownScope;
      }
    }
    throw this.rejectToken('scope non conforme');
  }

  /** Journalise le motif technique d'un refus et construit le 401 au message unique. */
  private rejectToken(reason: string): UnauthorizedException {
    this.logger.warn(`Jeton refusé (${reason}).`);
    return new UnauthorizedException(INVALID_TOKEN_MESSAGE);
  }
}
