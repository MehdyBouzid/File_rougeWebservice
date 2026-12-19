import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { patientsAccessibleTo } from '../../consents/consent-validity';
import { Patient } from '../entities/patient.entity';

@Injectable()
export class PatientsRepository {
  constructor(
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
  ) {}

  /** Retourne un patient seulement si le soignant le suit et dispose d'un consentement actif. */
  findFollowedById(
    patientId: string,
    caregiverId: string,
  ): Promise<Patient | null> {
    const where = patientsAccessibleTo(caregiverId);
    where.idPatient = patientId;
    return this.patients.findOneBy(where);
  }

  /**
   * Retourne une page de patients accessibles au soignant, avec le total. L'accès est filtré avant la
   * pagination et le comptage ; `patientId` en dernier critère départage les homonymes et rend l'ordre stable d'une page à l'autre.
   */
  listFollowed(
    caregiverId: string,
    page: number,
    size: number,
  ): Promise<[Patient[], number]> {
    return this.patients.findAndCount({
      where: patientsAccessibleTo(caregiverId),
      order: {
        nom: { direction: 'ASC', nulls: 'LAST' },
        prenom: { direction: 'ASC', nulls: 'LAST' },
        idPatient: 'ASC',
      },
      skip: page * size,
      take: size,
    });
  }
}
