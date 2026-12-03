import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { CaregiversModule } from '../caregivers/caregivers.module';
import { ThresholdsController } from './controllers/thresholds.controller';
import { ThresholdsService } from './services/thresholds.service';
import { ThresholdsAccessGuard } from './guards/thresholds-access.guard';
import { ThresholdsRepository } from './repositories/thresholds.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature(featureEntities.thresholds),
    CaregiversModule,
  ],
  controllers: [ThresholdsController],
  providers: [ThresholdsService, ThresholdsRepository, ThresholdsAccessGuard],
  exports: [ThresholdsService],
})
export class ThresholdsModule {}
