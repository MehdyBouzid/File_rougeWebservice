import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { CaregiversModule } from '../caregivers/caregivers.module';
import { AlertsController } from './controllers/alerts.controller';
import { AuthJwtModule } from '../auth-jwt/auth-jwt.module';
import { AlertsRepository } from './repositories/alerts.repository';
import { AlertsService } from './services/alerts.service';

@Module({
  imports: [
    AuthJwtModule,
    TypeOrmModule.forFeature(featureEntities.alerts),
    CaregiversModule,
  ],
  controllers: [AlertsController],
  providers: [AlertsService, AlertsRepository],
  exports: [AlertsService],
})
export class AlertsModule {}
