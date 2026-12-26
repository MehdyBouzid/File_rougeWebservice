import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { CaregiversRepository } from './repositories/caregivers.repository';
import { CaregiversService } from './services/caregivers.service';

@Module({
  imports: [TypeOrmModule.forFeature(featureEntities.caregivers)],
  providers: [CaregiversService, CaregiversRepository],
  exports: [CaregiversService],
})
export class CaregiversModule {}
