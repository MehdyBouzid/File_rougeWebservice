import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  IsRfc3339DateTime,
  toStrictQueryInt,
} from '../../../common/validation/validation.utils';
import { AlertStatus } from '../entities/alert.entity';

const MAX_SIZE = 100;
const MAX_PAGE = Math.floor(Number.MAX_SAFE_INTEGER / MAX_SIZE);

export class ListAlertsQueryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  patientId?: string;

  @IsOptional()
  @IsEnum(AlertStatus)
  status?: AlertStatus;

  @IsOptional()
  @IsString()
  @IsRfc3339DateTime()
  startDate?: string;

  @IsOptional()
  @IsString()
  @IsRfc3339DateTime()
  endDate?: string;

  @IsOptional()
  @Transform(toStrictQueryInt)
  @IsInt()
  @Min(0)
  @Max(MAX_PAGE)
  page?: number;

  @IsOptional()
  @Transform(toStrictQueryInt)
  @IsInt()
  @Min(1)
  @Max(MAX_SIZE)
  size?: number;
}
