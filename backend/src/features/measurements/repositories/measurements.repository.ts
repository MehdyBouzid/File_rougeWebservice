import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type DeepPartial, EntityManager, Repository } from 'typeorm';
import { periodBetween } from '../../../persistence/period-filter';
import { Patient } from '../../patients/entities/patient.entity';
import { MeasurementBatch } from '../entities/measurement-batch.entity';
import { Measurement } from '../entities/measurement.entity';

@Injectable()
export class MeasurementsRepository {
  constructor(
    @InjectRepository(Measurement)
    private readonly measurements: Repository<Measurement>,
  ) {}

  patientExists(manager: EntityManager, patientId: string): Promise<boolean> {
    return manager.existsBy(Patient, { idPatient: patientId });
  }

  // La clé primaire `batch_id` refuse un lot déjà reçu (violation unique 23505).
  async registerBatch(
    manager: EntityManager,
    batchId: string,
    patientId: string,
  ): Promise<void> {
    await manager
      .getRepository(MeasurementBatch)
      .insert({ batchId, idPatient: patientId });
  }

  saveAll(
    manager: EntityManager,
    measurements: DeepPartial<Measurement>[],
  ): Promise<Measurement[]> {
    return manager.getRepository(Measurement).save(measurements);
  }

  // Les plus récentes d'abord ; l'identifiant départage les horodatages égaux : l'ordre
  // reste stable d'une page à l'autre.
  listForPatient(
    patientId: string,
    start: Date | undefined,
    end: Date | undefined,
    page: number,
    size: number,
  ): Promise<[Measurement[], number]> {
    return this.measurements.findAndCount({
      select: {
        idMesure: true,
        horodatage: true,
        frequenceCardiaque: true,
        spo2: true,
        pas: true,
      },
      where: { idPatient: patientId, horodatage: periodBetween(start, end) },
      order: { horodatage: 'DESC', idMesure: 'ASC' },
      skip: page * size,
      take: size,
    });
  }
}
