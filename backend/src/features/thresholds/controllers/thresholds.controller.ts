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
import {
  createEtag,
  matchesIfNoneMatch,
} from '../../../common/cache/etag.util';
import { CreateThresholdDto } from '../dto/create-threshold.dto';
import type {
  ThresholdDto,
  ThresholdListDto,
} from '../dto/threshold-response.dto';
import { RequiredScope } from '../../auth-jwt/decorators/required-scope.decorator';
import { AuthJwtGuard } from '../../auth-jwt/guards/auth-jwt.guard';
import type { AuthenticatedCaregiverRequest } from '../../auth-jwt/interfaces/authenticated-request.interface';
import { ThresholdsService } from '../services/thresholds.service';

@Controller('patients/:patientId/seuils')
@UseGuards(AuthJwtGuard)
@RequiredScope('soignant')
export class ThresholdsController {
  constructor(private readonly thresholdsService: ThresholdsService) {}

  /** Liste les seuils d'un patient suivi par le soignant authentifié. */
  @Get()
  listPatientThresholds(
    @Req() request: AuthenticatedCaregiverRequest,
    @Param('patientId') patientId: string,
  ): Promise<ThresholdListDto> {
    return this.thresholdsService.listPatientThresholds(
      request.user.caregiverId,
      patientId,
    );
  }

  /** Retourne un seuil du patient. */
  @Get(':seuilId')
  async getPatientThreshold(
    @Req() request: AuthenticatedCaregiverRequest,
    @Param('patientId') patientId: string,
    @Param('seuilId') seuilId: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ThresholdDto | undefined> {
    const threshold = await this.thresholdsService.getPatientThreshold(
      request.user.caregiverId,
      patientId,
      seuilId,
    );
    const etag = createEtag(threshold);
    response.setHeader('ETag', etag);

    if (matchesIfNoneMatch(ifNoneMatch, etag)) {
      response.status(HttpStatus.NOT_MODIFIED);
      return;
    }

    return threshold;
  }

  /** Crée un seuil actif pour le patient (201) et renvoie son URL dans l'en-tête `Location`. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createPatientThreshold(
    @Req() request: AuthenticatedCaregiverRequest,
    @Param('patientId') patientId: string,
    @Body() thresholdCreation: CreateThresholdDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ThresholdDto> {
    const threshold = await this.thresholdsService.createPatientThreshold(
      request.user.caregiverId,
      patientId,
      thresholdCreation,
    );
    response.setHeader('ETag', createEtag(threshold));
    response.setHeader(
      'Location',
      `/patients/${encodeURIComponent(patientId)}/seuils/${encodeURIComponent(threshold.seuilId)}`,
    );
    return threshold;
  }

  /**
   * Modifie partiellement un seuil ; le corps est validé dans le Service, après les préconditions
   * If-Match.
   */
  @Patch(':seuilId')
  async updatePatientThreshold(
    @Req() request: AuthenticatedCaregiverRequest,
    @Param('patientId') patientId: string,
    @Param('seuilId') seuilId: string,
    @Body() body: unknown,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ThresholdDto> {
    const threshold = await this.thresholdsService.updatePatientThreshold(
      request.user.caregiverId,
      patientId,
      seuilId,
      body,
      ifMatch,
    );
    response.setHeader('ETag', createEtag(threshold));
    return threshold;
  }
}
