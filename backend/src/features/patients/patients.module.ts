import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { PatientsController } from './controllers/patients.controller';
import { PatientsService } from './services/patients.service';
import { PatientsAccessGuard } from './guards/patients-access.guard';
import { PatientsRepository } from './repositories/patients.repository';

@Module({
  imports: [TypeOrmModule.forFeature(featureEntities.patients)],
  controllers: [PatientsController],
  providers: [PatientsService, PatientsRepository, PatientsAccessGuard],
  exports: [PatientsService],
})
export class PatientsModule {}
