import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from './common/http/user-throttler.guard';
import { PatientsModule } from './features/patients/patients.module';
import { MeasurementsModule } from './features/measurements/measurements.module';
import { ThresholdsModule } from './features/thresholds/thresholds.module';
import { AlertsModule } from './features/alerts/alerts.module';
import { ConsentsModule } from './features/consents/consents.module';
import { CaregiversModule } from './features/caregivers/caregivers.module';
import { DatabaseModule } from './persistence/database.module';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [
          {
            ttl: Number(process.env.RATE_LIMIT_TTL_MS ?? 60_000),
            limit: Number(process.env.RATE_LIMIT_MAX ?? 60),
          },
        ],
      }),
    }),
    DatabaseModule,
    PatientsModule,
    MeasurementsModule,
    ThresholdsModule,
    AlertsModule,
    ConsentsModule,
    CaregiversModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: UserThrottlerGuard,
    },
  ],
})
export class AppModule {}
