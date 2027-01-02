import {
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthScope } from '../../../../../src/features/auth-jwt/constants/auth-scope';
import { AuthIdentityType } from '../../../../../src/features/auth-jwt/enums/auth-identity-type.enum';
import { AuthIdentity } from '../../../../../src/features/auth-jwt/entities/auth-identity.entity';
import { AuthIdentitiesRepository } from '../../../../../src/features/auth-jwt/repositories/auth-identities.repository';
import { AuthIdentityService } from '../../../../../src/features/auth-jwt/services/auth-identity.service';

const PATIENT_ID = '11111111-1111-1111-1111-111111111111';
const CAREGIVER_ID = '22222222-2222-2222-2222-222222222222';

describe('AuthIdentityService', () => {
  let findBySub: jest.Mock;
  let service: AuthIdentityService;

  /** Construit une identité de test avec les champs donnés. */
  function buildIdentity(
    type: AuthIdentityType,
    idPatient: string | null,
    idSoignant: string | null,
  ): AuthIdentity {
    const identity = new AuthIdentity();
    identity.sub = 'sub-1';
    identity.type = type;
    identity.idPatient = idPatient;
    identity.idSoignant = idSoignant;
    return identity;
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    findBySub = jest.fn();
    const repository = { findBySub: findBySub };
    service = new AuthIdentityService(
      repository as unknown as AuthIdentitiesRepository,
    );
  });

  it('retourne le patient d’une identité PATIENT avec le scope patient', async () => {
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.PATIENT, PATIENT_ID, null),
    );
    const user = await service.resolveAuthorizedUser(
      'sub-1',
      'patient',
      'patient',
    );
    expect(user).toEqual({ patientId: PATIENT_ID });
  });

  it('retourne le patient rattaché à une montre', async () => {
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.MONTRE, PATIENT_ID, null),
    );
    const user = await service.resolveAuthorizedUser(
      'sub-1',
      'montre',
      'montre',
    );
    expect(user).toEqual({ patientId: PATIENT_ID });
  });

  it('retourne le soignant d’une identité SOIGNANT', async () => {
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.SOIGNANT, null, CAREGIVER_ID),
    );
    const user = await service.resolveAuthorizedUser(
      'sub-1',
      'soignant',
      'soignant',
    );
    expect(user).toEqual({ caregiverId: CAREGIVER_ID });
  });

  it('relit la base à chaque appel, sans cache', async () => {
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.PATIENT, PATIENT_ID, null),
    );
    await service.resolveAuthorizedUser('sub-1', 'patient', 'patient');
    await service.resolveAuthorizedUser('sub-1', 'patient', 'patient');
    expect(findBySub).toHaveBeenCalledTimes(2);
    expect(findBySub).toHaveBeenCalledWith('sub-1');
  });

  it('refuse en 401 un sub sans association, même si le scope est insuffisant', async () => {
    findBySub.mockResolvedValue(null);
    await expect(
      service.resolveAuthorizedUser('sub-1', 'montre', 'soignant'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuse en 403 un scope insuffisant pour la route', async () => {
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.PATIENT, PATIENT_ID, null),
    );
    await expect(
      service.resolveAuthorizedUser('sub-1', 'patient', 'soignant'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  const incompatibleCases: Array<[AuthIdentityType, AuthScope]> = [
    [AuthIdentityType.PATIENT, 'montre'],
    [AuthIdentityType.PATIENT, 'soignant'],
    [AuthIdentityType.MONTRE, 'patient'],
    [AuthIdentityType.MONTRE, 'soignant'],
    [AuthIdentityType.SOIGNANT, 'patient'],
    [AuthIdentityType.SOIGNANT, 'montre'],
  ];
  for (const incompatibleCase of incompatibleCases) {
    const identityType = incompatibleCase[0];
    const tokenScope = incompatibleCase[1];
    it(`refuse en 403 le type ${identityType} avec le scope ${tokenScope}`, async () => {
      findBySub.mockResolvedValue(
        buildIdentity(identityType, PATIENT_ID, CAREGIVER_ID),
      );
      await expect(
        service.resolveAuthorizedUser('sub-1', tokenScope, tokenScope),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  }

  // Changement voulu : une identité incohérente est une erreur interne (500), plus un refus de jeton (401).
  it('répond 500 pour une association incohérente (cible absente)', async () => {
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.SOIGNANT, null, null),
    );
    await expect(
      service.resolveAuthorizedUser('sub-1', 'soignant', 'soignant'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    findBySub.mockResolvedValue(
      buildIdentity(AuthIdentityType.PATIENT, null, null),
    );
    await expect(
      service.resolveAuthorizedUser('sub-1', 'patient', 'patient'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('laisse remonter une panne de la base, sans la convertir en 401', async () => {
    const databaseFailure = new Error('connexion perdue');
    findBySub.mockRejectedValue(databaseFailure);
    await expect(
      service.resolveAuthorizedUser('sub-1', 'patient', 'patient'),
    ).rejects.toBe(databaseFailure);
  });
});
