import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination-query.dto';
import { IsRfc3339DateTime } from '../../../common/validation/validation.utils';

export class ListMeasurementsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @IsRfc3339DateTime()
  startDate?: string;

  @IsOptional()
  @IsString()
  @IsRfc3339DateTime()
  endDate?: string;
}
