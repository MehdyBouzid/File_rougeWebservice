import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthJwtGuard } from '../../../../../src/features/auth-jwt/guards/auth-jwt.guard';
import { PatientsController } from '../../../../../src/features/patients/controllers/patients.controller';
import type { ListPatientsQueryDto } from '../../../../../src/features/patients/dto/list-patients-query.dto';
import { PatientDto } from '../../../../../src/features/patients/dto/patient-response.dto';
import type { AuthenticatedCaregiverRequest } from '../../../../../src/features/auth-jwt/interfaces/authenticated-request.interface';
import { PatientsService } from '../../../../../src/features/patients/services/patients.service';

// Appels unitaires directs : ils vérifient la délégation, pas l’authentification.
const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

describe('PatientsController', () => {
  let controller: PatientsController;
  const service = {
    listPatients: jest.fn(),
    getPatient: jest.fn(),
  };
  const request = {
    user: { caregiverId: CAREGIVER_ID },
  } as AuthenticatedCaregiverRequest;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [PatientsController],
      providers: [{ provide: PatientsService, useValue: service }],
    })
      .overrideGuard(AuthJwtGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();
    controller = moduleRef.get(PatientsController);
  });

  it('transmet au Service l’identité serveur et la pagination de la liste', async () => {
    const query: ListPatientsQueryDto = { page: 2, size: 10 };
    const page = {
      items: [],
      page: 2,
      size: 10,
      totalItems: 0,
      totalPages: 0,
      links: { self: '/patients?page=2&size=10', next: null, prev: null },
    };
    service.listPatients.mockResolvedValue(page);

    await expect(controller.listPatients(request, query)).resolves.toBe(page);
    expect(service.listPatients).toHaveBeenCalledWith(CAREGIVER_ID, query);
    expect(service.getPatient).not.toHaveBeenCalled();
  });

  it('transmet au Service l’identité serveur et le patient demandé', async () => {
    const patient = new PatientDto({
      idPatient: PATIENT_ID,
      nom: null,
      prenom: null,
      dateNaissance: null,
    });
    service.getPatient.mockResolvedValue(patient);

    await expect(controller.getPatient(request, PATIENT_ID)).resolves.toBe(
      patient,
    );
    expect(service.getPatient).toHaveBeenCalledWith(CAREGIVER_ID, PATIENT_ID);
    expect(service.listPatients).not.toHaveBeenCalled();
  });

  it('laisse remonter le 404 du Service sans fabriquer de réponse', async () => {
    const error = new NotFoundException('Patient introuvable.');
    service.getPatient.mockRejectedValue(error);

    await expect(controller.getPatient(request, PATIENT_ID)).rejects.toBe(
      error,
    );
  });

  it('laisse remonter les erreurs de liste sans les masquer', async () => {
    const error = new Error('connexion perdue');
    service.listPatients.mockRejectedValue(error);

    await expect(controller.listPatients(request, {})).rejects.toBe(error);
  });
});
