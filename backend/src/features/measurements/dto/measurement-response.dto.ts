import type { PaginationLinks } from '../../../common/http/pagination.util';
import type { Measurement } from '../entities/measurement.entity';

// Accusé de réception d'un lot : `count` est le nombre de mesures enregistrées.
export class BatchReceiptDto {
  readonly batchId: string;
  readonly patientId: string;
  readonly count: number;

  constructor(batchId: string, patientId: string, count: number) {
    this.batchId = batchId;
    this.patientId = patientId;
    this.count = count;
  }
}

export class MeasurementResponseDto {
  readonly horodatage: string;
  readonly frequenceCardiaque: number;
  readonly spo2: number;
  readonly pas: number;

  constructor(
    measurement: Pick<
      Measurement,
      'horodatage' | 'frequenceCardiaque' | 'spo2' | 'pas'
    >,
  ) {
    this.horodatage = measurement.horodatage.toISOString();
    this.frequenceCardiaque = measurement.frequenceCardiaque;
    this.spo2 = measurement.spo2;
    this.pas = measurement.pas;
  }
}

export interface MeasurementPageDto {
  items: MeasurementResponseDto[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  links: PaginationLinks;
}
