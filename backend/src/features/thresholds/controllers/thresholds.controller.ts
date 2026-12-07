import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CreateThresholdDto } from '../dto/create-threshold.dto';
import { PatchThresholdDto } from '../dto/patch-threshold.dto';
import type {
  ThresholdDto,
  ThresholdListDto,
} from '../dto/threshold-response.dto';
import {
  type AuthenticatedThresholdRequest,
  ThresholdsAccessGuard,
} from '../guards/thresholds-access.guard';
import { ThresholdsService } from '../services/thresholds.service';

@Controller('patients/:patientId/seuils')
@UseGuards(ThresholdsAccessGuard)
export class ThresholdsController {
  constructor(private readonly thresholdsService: ThresholdsService) {}

  @Get()
  listPatientThresholds(
    @Req() request: AuthenticatedThresholdRequest,
    @Param('patientId') patientId: string,
  ): Promise<ThresholdListDto> {
    return this.thresholdsService.listPatientThresholds(
      request.user.caregiverId,
      patientId,
    );
  }

  @Get(':seuilId')
  getPatientThreshold(
    @Req() request: AuthenticatedThresholdRequest,
    @Param('patientId') patientId: string,
    @Param('seuilId') seuilId: string,
  ): Promise<ThresholdDto> {
    // If-None-Match et l’ETag restent à raccorder avant l’ouverture des routes.
    return this.thresholdsService.getPatientThreshold(
      request.user.caregiverId,
      patientId,
      seuilId,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createPatientThreshold(
    @Req() request: AuthenticatedThresholdRequest,
    @Param('patientId') patientId: string,
    @Body() dto: CreateThresholdDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ThresholdDto> {
    const threshold = await this.thresholdsService.createPatientThreshold(
      request.user.caregiverId,
      patientId,
      dto,
    );
    response.setHeader(
      'Location',
      `/patients/${encodeURIComponent(patientId)}/seuils/${encodeURIComponent(threshold.seuilId)}`,
    );
    return threshold;
  }

  @Patch(':seuilId')
  updatePatientThreshold(
    @Req() request: AuthenticatedThresholdRequest,
    @Param('patientId') patientId: string,
    @Param('seuilId') seuilId: string,
    @Body() dto: PatchThresholdDto,
    @Headers('if-match') ifMatch: string | undefined,
  ): Promise<ThresholdDto> {
    // Le Service refuse l’écriture tant que le contrôle If-Match n’est pas raccordé.
    return this.thresholdsService.updatePatientThreshold(
      request.user.caregiverId,
      patientId,
      seuilId,
      dto,
      ifMatch,
    );
  }
}
