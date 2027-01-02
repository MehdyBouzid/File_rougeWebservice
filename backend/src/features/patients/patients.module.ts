import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { PatientsController } from './controllers/patients.controller';
import { PatientsService } from './services/patients.service';
import { AuthJwtModule } from '../auth-jwt/auth-jwt.module';
import { PatientsRepository } from './repositories/patients.repository';

@Module({
  imports: [AuthJwtModule, TypeOrmModule.forFeature(featureEntities.patients)],
  controllers: [PatientsController],
  providers: [PatientsService, PatientsRepository],
  exports: [PatientsService],
})
export class PatientsModule {}
