import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ProblemDetailsFilter } from '../../../common/http/problem-details.filter';
import type { AlertDetailDto, AlertPageDto } from '../dto/alert-response.dto';
import { AlertUpdateDto } from '../dto/alert-update.dto';
import { ListAlertsQueryDto } from '../dto/list-alerts-query.dto';
import {
  AlertsAccessGuard,
  type AuthenticatedAlertsRequest,
} from '../guards/alerts-access.guard';
import { AlertsService } from '../services/alerts.service';

@Controller()
@UseFilters(ProblemDetailsFilter)
@UseGuards(AlertsAccessGuard)
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Get('alerts')
  listAlerts(
    @Req() request: AuthenticatedAlertsRequest,
    @Query() query: ListAlertsQueryDto,
  ): Promise<AlertPageDto> {
    return this.alertsService.listAlerts(request.user.caregiverId, query);
  }

  @Get('alerts/:alertId')
  getAlert(
    @Req() request: AuthenticatedAlertsRequest,
    @Param('alertId') alertId: string,
  ): Promise<AlertDetailDto> {
    return this.alertsService.getAlertDetail(request.user.caregiverId, alertId);
  }

  @Patch('alerts/:alertId')
  acknowledgeAlert(
    @Req() request: AuthenticatedAlertsRequest,
    @Param('alertId') alertId: string,
    @Body() dto: AlertUpdateDto,
  ): Promise<AlertDetailDto> {
    return this.alertsService.acknowledgeAlert(
      request.user.caregiverId,
      alertId,
      dto,
    );
  }
}
