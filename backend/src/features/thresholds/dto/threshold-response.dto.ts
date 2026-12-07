import type { MeasurementType } from '../../../common/types/measurement-type.enum';
import type { Threshold } from '../entities/threshold.entity';

export class ThresholdDto {
  readonly seuilId: string;
  readonly patientId: string;
  readonly typeMesure: MeasurementType;
  readonly valeurMin: number;
  readonly valeurMax: number;
  readonly actif: boolean;

  constructor(
    threshold: Pick<
      Threshold,
      | 'idSeuil'
      | 'idPatient'
      | 'typeMesure'
      | 'valeurMin'
      | 'valeurMax'
      | 'actif'
    >,
  ) {
    this.seuilId = threshold.idSeuil;
    this.patientId = threshold.idPatient;
    this.typeMesure = threshold.typeMesure;
    this.valeurMin = threshold.valeurMin;
    this.valeurMax = threshold.valeurMax;
    this.actif = threshold.actif;
  }
}

export interface ThresholdListDto {
  items: ThresholdDto[];
}
