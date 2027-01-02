import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { CaregiversModule } from '../caregivers/caregivers.module';
import { ThresholdsController } from './controllers/thresholds.controller';
import { ThresholdsService } from './services/thresholds.service';
import { AuthJwtModule } from '../auth-jwt/auth-jwt.module';
import { ThresholdsRepository } from './repositories/thresholds.repository';

@Module({
  imports: [
    AuthJwtModule,
    TypeOrmModule.forFeature(featureEntities.thresholds),
    CaregiversModule,
  ],
  controllers: [ThresholdsController],
  providers: [ThresholdsService, ThresholdsRepository],
  exports: [ThresholdsService],
})
export class ThresholdsModule {}
