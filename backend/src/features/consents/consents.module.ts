import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { featureEntities } from '../../persistence/feature-entities.generated';
import { ConsentsController } from './controllers/consents.controller';
import { ConsentsAccessGuard } from './guards/consents-access.guard';
import { ConsentsRepository } from './repositories/consents.repository';
import { ConsentsService } from './services/consents.service';

@Module({
  imports: [TypeOrmModule.forFeature(featureEntities.consents)],
  controllers: [ConsentsController],
  providers: [ConsentsService, ConsentsRepository, ConsentsAccessGuard],
  exports: [ConsentsService],
})
export class ConsentsModule {}
