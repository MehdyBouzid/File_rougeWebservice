import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { ListPatientsQueryDto } from '../dto/list-patients-query.dto';
import type { PatientDto, PatientPageDto } from '../dto/patient-response.dto';
import {
  type AuthenticatedCaregiverRequest,
  PatientsAccessGuard,
} from '../guards/patients-access.guard';
import { PatientsService } from '../services/patients.service';

@Controller('patients')
@UseGuards(PatientsAccessGuard)
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  /** Liste paginée des patients suivis par le soignant authentifié. */
  @Get()
  listPatients(
    @Req() request: AuthenticatedCaregiverRequest,
    @Query() query: ListPatientsQueryDto,
  ): Promise<PatientPageDto> {
    const caregiverId = request.user.caregiverId;
    return this.patientsService.listPatients(caregiverId, query);
  }

  /** Retourne un patient suivi par le soignant authentifié. */
  @Get(':patientId')
  getPatient(
    @Req() request: AuthenticatedCaregiverRequest,
    @Param('patientId') patientId: string,
  ): Promise<PatientDto> {
    const caregiverId = request.user.caregiverId;
    return this.patientsService.getPatient(caregiverId, patientId);
  }
}
