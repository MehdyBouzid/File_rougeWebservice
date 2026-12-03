import type { PaginationLinks } from '../../../common/http/pagination.util';
import type { Patient } from '../entities/patient.entity';

// Projection explicite des quatre propriétés validées, sans exposer les relations.
// Le validateur OpenAPI contrôle les formats et longueurs des réponses HTTP ;
// pour une date, seule la forme est vérifiée, pas son existence au calendrier.
export class PatientDto {
  readonly patientId: string;
  readonly nom: string | null;
  readonly prenom: string | null;
  readonly dateNaissance: string | null;

  constructor(
    patient: Pick<Patient, 'idPatient' | 'nom' | 'prenom' | 'dateNaissance'>,
  ) {
    this.patientId = patient.idPatient;
    this.nom = patient.nom;
    this.prenom = patient.prenom;
    this.dateNaissance = patient.dateNaissance;
  }
}

export interface PatientPageDto {
  items: PatientDto[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  links: PaginationLinks;
}
