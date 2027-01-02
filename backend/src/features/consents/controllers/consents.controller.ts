import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ConsentListDto } from '../dto/consent-response.dto';
import { RequiredScope } from '../../auth-jwt/decorators/required-scope.decorator';
import { AuthJwtGuard } from '../../auth-jwt/guards/auth-jwt.guard';
import type { AuthenticatedPatientRequest } from '../../auth-jwt/interfaces/authenticated-request.interface';
import { ConsentsService } from '../services/consents.service';

@Controller('patients/me/consents')
@UseGuards(AuthJwtGuard)
@RequiredScope('patient')
export class ConsentsController {
  constructor(private readonly consentsService: ConsentsService) {}

  /** Liste les consentements du patient authentifié. */
  @Get()
  listMyConsents(
    @Req() request: AuthenticatedPatientRequest,
  ): Promise<ConsentListDto> {
    return this.consentsService.listMyConsents(request.user.patientId);
  }

  /** Retire un consentement du patient authentifié (204, sans corps). */
  @Delete(':consentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  withdrawConsent(
    @Req() request: AuthenticatedPatientRequest,
    @Param('consentId') consentId: string,
  ): Promise<void> {
    return this.consentsService.withdrawConsent(
      request.user.patientId,
      consentId,
    );
  }
}
