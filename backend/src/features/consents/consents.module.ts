import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { ConsentsController } from './controllers/consents.controller';
import { AuthJwtModule } from '../auth-jwt/auth-jwt.module';
import { ConsentsRepository } from './repositories/consents.repository';
import { ConsentsService } from './services/consents.service';

@Module({
  imports: [AuthJwtModule, TypeOrmModule.forFeature(featureEntities.consents)],
  controllers: [ConsentsController],
  providers: [ConsentsService, ConsentsRepository],
  exports: [ConsentsService],
})
export class ConsentsModule {}
