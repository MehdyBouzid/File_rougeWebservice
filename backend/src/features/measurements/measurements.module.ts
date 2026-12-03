import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { AlertsModule } from '../alerts/alerts.module';
import { CaregiversModule } from '../caregivers/caregivers.module';
import { MeasurementsController } from './controllers/measurements.controller';
import { MeasurementsAccessGuard } from './guards/measurements-access.guard';
import { MeasurementsRepository } from './repositories/measurements.repository';
import { MeasurementsService } from './services/measurements.service';

@Module({
  imports: [
    TypeOrmModule.forFeature(featureEntities.measurements),
    CaregiversModule,
    AlertsModule,
  ],
  controllers: [MeasurementsController],
  providers: [
    MeasurementsService,
    MeasurementsRepository,
    MeasurementsAccessGuard,
  ],
  exports: [MeasurementsService],
})
export class MeasurementsModule {}
