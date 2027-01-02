import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { AuthJwtModule } from '../auth-jwt/auth-jwt.module';
import { AlertsModule } from '../alerts/alerts.module';
import { CaregiversModule } from '../caregivers/caregivers.module';
import { MeasurementsController } from './controllers/measurements.controller';
import { MeasurementsRepository } from './repositories/measurements.repository';
import { MeasurementsService } from './services/measurements.service';

@Module({
  imports: [
    TypeOrmModule.forFeature(featureEntities.measurements),
    CaregiversModule,
    AuthJwtModule,
    AlertsModule,
  ],
  controllers: [MeasurementsController],
  providers: [MeasurementsService, MeasurementsRepository],
  exports: [MeasurementsService],
})
export class MeasurementsModule {}
