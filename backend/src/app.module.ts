import { Module } from '@nestjs/common';
import { PatientsModule } from './features/patients/patients.module';
import { MeasurementsModule } from './features/measurements/measurements.module';
import { ThresholdsModule } from './features/thresholds/thresholds.module';
import { AlertsModule } from './features/alerts/alerts.module';
import { ConsentsModule } from './features/consents/consents.module';
import { CaregiversModule } from './features/caregivers/caregivers.module';
import { DatabaseModule } from './persistence/database.module';
import { AuthJwtModule } from './features/auth-jwt/auth-jwt.module';
import { HealthController } from './common/health/health.controller';

@Module({
  controllers: [HealthController],
  imports: [
    DatabaseModule,
    AuthJwtModule,
    PatientsModule,
    MeasurementsModule,
    ThresholdsModule,
    AlertsModule,
    ConsentsModule,
    CaregiversModule,
  ],
})
export class AppModule {}
