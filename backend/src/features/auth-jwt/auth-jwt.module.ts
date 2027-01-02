import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { createRemoteKeyResolver } from './config/auth-jwt-key-resolver';
import { AuthJwtConfig } from './config/auth-jwt.config';
import { AUTH_JWT_KEY_RESOLVER } from './constants/auth-jwt.tokens';
import { AuthIdentitiesRepository } from './repositories/auth-identities.repository';
import { AuthIdentityService } from './services/auth-identity.service';
import { JwtVerifierService } from './services/jwt-verifier.service';

// Resource Server : vérifie les jetons d'un émetteur externe et n'en signe aucun.
// Un Controller protégé importe ce module pour que Nest puisse créer AuthJwtGuard.
@Module({
  imports: [TypeOrmModule.forFeature(featureEntities['auth-jwt'])],
  providers: [
    {
      provide: AuthJwtConfig,
      /** Valide la configuration au démarrage, pour refuser de démarrer si elle est incomplète. */
      useFactory: (): AuthJwtConfig => {
        return new AuthJwtConfig(process.env);
      },
    },
    {
      provide: AUTH_JWT_KEY_RESOLVER,
      useFactory: createRemoteKeyResolver,
      inject: [AuthJwtConfig],
    },
    AuthIdentitiesRepository,
    AuthIdentityService,
    JwtVerifierService,
  ],
  exports: [AuthIdentityService, JwtVerifierService],
})
export class AuthJwtModule {}
