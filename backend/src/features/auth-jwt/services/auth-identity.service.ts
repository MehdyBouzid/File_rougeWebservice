import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ACCESS_DENIED_MESSAGE,
  INVALID_TOKEN_MESSAGE,
} from '../constants/auth-jwt.errors';
import type { AuthScope } from '../constants/auth-scope';
import type { AuthIdentity } from '../entities/auth-identity.entity';
import { AuthIdentityType } from '../enums/auth-identity-type.enum';
import type { AuthenticatedUser } from '../interfaces/authenticated-request.interface';
import { AuthIdentitiesRepository } from '../repositories/auth-identities.repository';

// Scope que doit porter le jeton pour chaque type d'identité enregistré en base.
const SCOPE_BY_IDENTITY_TYPE: Record<AuthIdentityType, AuthScope> = {
  [AuthIdentityType.MONTRE]: 'montre',
  [AuthIdentityType.PATIENT]: 'patient',
  [AuthIdentityType.SOIGNANT]: 'soignant',
};

@Injectable()
export class AuthIdentityService {
  private readonly logger = new Logger(AuthIdentityService.name);

  constructor(
    private readonly authIdentitiesRepository: AuthIdentitiesRepository,
  ) {}

  /**
   * Relit l'association du sub à chaque appel et retourne l'identité métier autorisée sur la route.
   * Sans association : 401. Scope ou type d'identité incompatible : 403.
   */
  async resolveAuthorizedUser(
    subject: string,
    tokenScope: AuthScope,
    requiredScope: AuthScope,
  ): Promise<AuthenticatedUser> {
    const identity = await this.authIdentitiesRepository.findBySub(subject);
    if (identity === null) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    const identityScope = SCOPE_BY_IDENTITY_TYPE[identity.type];
    if (tokenScope !== requiredScope || identityScope !== tokenScope) {
      throw new ForbiddenException(ACCESS_DENIED_MESSAGE);
    }

    return this.buildAuthenticatedUser(identity);
  }

  /** Désigne la cible métier de l'identité : le soignant lui-même, sinon le patient rattaché. */
  private buildAuthenticatedUser(identity: AuthIdentity): AuthenticatedUser {
    if (identity.type === AuthIdentityType.SOIGNANT) {
      if (identity.idSoignant === null) {
        throw this.reportInconsistentIdentity();
      }
      return { caregiverId: identity.idSoignant };
    }

    if (identity.idPatient === null) {
      throw this.reportInconsistentIdentity();
    }
    return { patientId: identity.idPatient };
  }

  /** Signale une association sans cible, anomalie de la base qui relève d'un 500 et non d'un refus. */
  private reportInconsistentIdentity(): InternalServerErrorException {
    this.logger.error('Identité d’authentification incohérente en base.');
    return new InternalServerErrorException();
  }
}
