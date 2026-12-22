import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { toStrictQueryInt } from '../validation/validation.utils';

export const DEFAULT_PAGE = 0;
export const DEFAULT_PAGE_SIZE = 50;
const MAX_SIZE = 100;
// Au-delà, le décalage page × size ne serait plus un entier exact : refus en 400.
const MAX_PAGE = Math.floor(Number.MAX_SAFE_INTEGER / MAX_SIZE);

// Paramètres de pagination du contrat, communs à toutes les listes paginées.
// Les DTO de requête de chaque feature l'étendent (class-validator hérite des décorateurs).
export class PaginationQueryDto {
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
