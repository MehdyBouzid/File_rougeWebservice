import { Injectable, NotFoundException } from '@nestjs/common';
import { buildPaginationLinks } from '../../../common/http/pagination.util';
import { isUuid } from '../../../common/validation/validation.utils';
import type { ListPatientsQueryDto } from '../dto/list-patients-query.dto';
import { PatientDto, type PatientPageDto } from '../dto/patient-response.dto';
import type { Patient } from '../entities/patient.entity';
import { PatientsRepository } from '../repositories/patients.repository';

const PATIENT_NOT_FOUND = 'Patient introuvable.';

// Identité fournie par l’authentification, jamais par un paramètre client.
// Le Guard ferme les routes jusqu’au raccordement de JWT.
@Injectable()
export class PatientsService {
  constructor(private readonly patientsRepository: PatientsRepository) {}

  async listPatients(
    caregiverId: string,
    query: ListPatientsQueryDto,
  ): Promise<PatientPageDto> {
    const page = query.page ?? 0;
    const size = query.size ?? 50;

    // Un UUID invalide donne une page vide sans accès SQL.
    // Le Repository filtre par suivi et consentement actif avant pagination et comptage.
    const [patients, totalItems]: [Patient[], number] = isUuid(caregiverId)
      ? await this.patientsRepository.listFollowed(caregiverId, page, size)
      : [[], 0];

    const totalPages = Math.ceil(totalItems / size);

    return {
      // N’exposer que les champs du contrat, sans les relations de l’Entity.
      items: patients.map((patient) => new PatientDto(patient)),
      page,
      size,
      totalItems,
      totalPages,
      links: buildPaginationLinks('/patients', page, size, totalPages),
    };
  }

  async getPatient(
    caregiverId: string,
    patientId: string,
  ): Promise<PatientDto> {
    // Les identifiants invalides sont refusés sans requête SQL.
    const patient =
      isUuid(caregiverId) && isUuid(patientId)
        ? await this.patientsRepository.findFollowedById(patientId, caregiverId)
        : null;

    // Un même 404 masque la distinction entre patient absent, non suivi et identifiant invalide.
    if (!patient) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    return new PatientDto(patient);
  }
}
