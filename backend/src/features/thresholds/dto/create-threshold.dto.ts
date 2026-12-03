import { IsDefined, IsEnum, IsNumber } from 'class-validator';
import { MeasurementType } from '../../../common/types/measurement-type.enum';

export class CreateThresholdDto {
  @IsDefined()
  @IsEnum(MeasurementType)
  typeMesure!: MeasurementType;

  @IsDefined()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  valeurMin!: number;

  @IsDefined()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  valeurMax!: number;
}
