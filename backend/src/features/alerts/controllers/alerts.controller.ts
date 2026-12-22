import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AlertDetailDto, AlertPageDto } from '../dto/alert-response.dto';
import { AlertUpdateDto } from '../dto/alert-update.dto';
import { ListAlertsQueryDto } from '../dto/list-alerts-query.dto';
import {
  AlertsAccessGuard,
  type AuthenticatedAlertsRequest,
} from '../guards/alerts-access.guard';
import { AlertsService } from '../services/alerts.service';

@Controller()
@UseGuards(AlertsAccessGuard)
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  /**
   * Liste paginée des alertes accessibles au soignant, avec filtres optionnels (patient, statut,
   * période).
   */
  @Get('alerts')
  listAlerts(
    @Req() request: AuthenticatedAlertsRequest,
    @Query() query: ListAlertsQueryDto,
  ): Promise<AlertPageDto> {
    return this.alertsService.listAlerts(request.user.caregiverId, query);
  }

  /** Retourne le détail d'une alerte accessible au soignant. */
  @Get('alerts/:alertId')
  getAlert(
    @Req() request: AuthenticatedAlertsRequest,
    @Param('alertId') alertId: string,
  ): Promise<AlertDetailDto> {
    return this.alertsService.getAlertDetail(request.user.caregiverId, alertId);
  }

  /** Acquitte une alerte active en changeant son statut. */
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
