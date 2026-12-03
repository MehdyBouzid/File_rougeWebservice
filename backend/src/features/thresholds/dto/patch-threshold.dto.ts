import { IsBoolean, IsDefined, IsNumber, ValidateIf } from 'class-validator';

// L'absence est permise ; null est refusé. Le Service doit aussi refuser le PATCH vide.
export class PatchThresholdDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsDefined()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  valeurMin?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsDefined()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  valeurMax?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsDefined()
  @IsBoolean()
  actif?: boolean;
}
