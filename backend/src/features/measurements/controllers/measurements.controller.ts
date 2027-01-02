import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { RequiredScope } from '../../auth-jwt/decorators/required-scope.decorator';
import { AuthJwtGuard } from '../../auth-jwt/guards/auth-jwt.guard';
import type {
  AuthenticatedCaregiverRequest,
  AuthenticatedPatientRequest,
} from '../../auth-jwt/interfaces/authenticated-request.interface';
import { ListMeasurementsQueryDto } from '../dto/list-measurements-query.dto';
import { MeasurementBatchDto } from '../dto/measurement-batch.dto';
import type {
  BatchReceiptDto,
  MeasurementPageDto,
} from '../dto/measurement-response.dto';
import { MeasurementsService } from '../services/measurements.service';

@Controller()
export class MeasurementsController {
  constructor(private readonly measurementsService: MeasurementsService) {}

  /** Reçoit un lot de mesures (201) et renvoie son URL dans l'en-tête `Location`. */
  @Post('measurements')
  @UseGuards(AuthJwtGuard)
  @RequiredScope('montre')
  @HttpCode(HttpStatus.CREATED)
  async ingestMeasurements(
    @Req() request: AuthenticatedPatientRequest,
    @Body() batch: MeasurementBatchDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<BatchReceiptDto> {
    const receipt = await this.measurementsService.ingestBatch(
      request.user.patientId,
      batch,
    );
    response.setHeader(
      'Location',
      `/measurements/${encodeURIComponent(receipt.batchId)}`,
    );
    return receipt;
  }

  /**
   * Liste paginée des mesures d'un patient suivi par le soignant, avec filtre de période optionnel.
   */
  @Get('patients/:patientId/measurements')
  @UseGuards(AuthJwtGuard)
  @RequiredScope('soignant')
  listPatientMeasurements(
    @Req() request: AuthenticatedCaregiverRequest,
    @Param('patientId') patientId: string,
    @Query() query: ListMeasurementsQueryDto,
  ): Promise<MeasurementPageDto> {
    return this.measurementsService.listPatientMeasurements(
      request.user.caregiverId,
      patientId,
      query,
    );
  }
}
