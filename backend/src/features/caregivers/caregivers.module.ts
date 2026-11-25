import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { SuivreModule } from '../suivre/suivre.module';
import { CaregiversController } from './controllers/caregivers.controller';
import { CaregiversRepository } from './repositories/caregivers.repository';
import { CaregiversService } from './services/caregivers.service';

@Module({
  imports: [TypeOrmModule.forFeature(featureEntities.caregivers), SuivreModule],
  controllers: [CaregiversController],
  providers: [CaregiversService, CaregiversRepository],
  exports: [CaregiversService],
})
export class CaregiversModule {}
