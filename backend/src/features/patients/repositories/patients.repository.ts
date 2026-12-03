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

  // Le suivi et un consentement actif sont requis pour chaque lecture.
  findFollowedById(
    patientId: string,
    caregiverId: string,
  ): Promise<Patient | null> {
    return this.patients.findOneBy({
      idPatient: patientId,
      ...patientsAccessibleTo(caregiverId),
    });
  }

  // L'accès est filtré avant la pagination et le comptage. `patientId` en dernier critère
  // départage les homonymes : l'ordre reste stable d'une page à l'autre.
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
