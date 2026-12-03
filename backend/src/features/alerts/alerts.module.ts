import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { CaregiversModule } from '../caregivers/caregivers.module';
import { AlertsController } from './controllers/alerts.controller';
import { AlertsAccessGuard } from './guards/alerts-access.guard';
import { AlertsRepository } from './repositories/alerts.repository';
import { AlertsService } from './services/alerts.service';

@Module({
  imports: [TypeOrmModule.forFeature(featureEntities.alerts), CaregiversModule],
  controllers: [AlertsController],
  providers: [AlertsService, AlertsRepository, AlertsAccessGuard],
  exports: [AlertsService],
})
export class AlertsModule {}
