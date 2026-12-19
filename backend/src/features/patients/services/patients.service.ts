import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
} from '../../../common/http/pagination-query.dto';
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

  /** Retourne la page de patients accessibles au soignant, avec totaux et liens de navigation. */
  async listPatients(
    caregiverId: string,
    query: ListPatientsQueryDto,
  ): Promise<PatientPageDto> {
    let page = DEFAULT_PAGE;
    if (query.page !== undefined) {
      page = query.page;
    }
    let size = DEFAULT_PAGE_SIZE;
    if (query.size !== undefined) {
      size = query.size;
    }

    // Un UUID invalide donne une page vide sans accès SQL.
    // Le Repository filtre par suivi et consentement actif avant pagination et comptage.
    let followedPatients: Patient[] = [];
    let totalItems = 0;
    if (isUuid(caregiverId)) {
      const followedPatientsAndCount =
        await this.patientsRepository.listFollowed(caregiverId, page, size);
      followedPatients = followedPatientsAndCount[0];
      totalItems = followedPatientsAndCount[1];
    }

    const totalPages = Math.ceil(totalItems / size);

    // N’exposer que les champs du contrat, sans les relations de l’Entity.
    const patientDtos: PatientDto[] = [];
    for (const patient of followedPatients) {
      patientDtos.push(new PatientDto(patient));
    }

    return {
      items: patientDtos,
      page: page,
      size: size,
      totalItems: totalItems,
      totalPages: totalPages,
      links: buildPaginationLinks('/patients', page, size, totalPages),
    };
  }

  /**
   * Retourne un patient accessible au soignant, ou 404 s'il est absent, non suivi ou sans
   * consentement actif.
   */
  async getPatient(
    caregiverId: string,
    patientId: string,
  ): Promise<PatientDto> {
    // Un même 404 masque la distinction entre patient absent, non suivi et identifiant invalide.
    // Les identifiants invalides sont refusés sans requête SQL.
    if (!isUuid(caregiverId) || !isUuid(patientId)) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    const patient = await this.patientsRepository.findFollowedById(
      patientId,
      caregiverId,
    );
    if (!patient) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    return new PatientDto(patient);
  }
}
