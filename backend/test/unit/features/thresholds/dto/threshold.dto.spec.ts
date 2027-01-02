import { BadRequestException, type Type } from '@nestjs/common';
import { CreateThresholdDto } from '../../../../../src/features/thresholds/dto/create-threshold.dto';
import { PatchThresholdDto } from '../../../../../src/features/thresholds/dto/patch-threshold.dto';
import { createGlobalValidationPipe } from '../../../../../src/validation.pipe';

const valid = {
  typeMesure: 'FREQUENCE_CARDIAQUE',
  valeurMin: 60,
  valeurMax: 100,
};

function validate(value: unknown, metatype: Type<unknown>) {
  return createGlobalValidationPipe().transform(value, {
    type: 'body',
    metatype,
  });
}

describe('DTO Seuils', () => {
  it('accepte la création contractuelle sans convertir les nombres', async () => {
    await expect(validate(valid, CreateThresholdDto)).resolves.toMatchObject(
      valid,
    );
  });

  it.each([
    Object.assign({}, valid, { valeurMin: undefined }),
    Object.assign({}, valid, { valeurMax: null }),
    Object.assign({}, valid, { valeurMin: '60' }),
    Object.assign({}, valid, { valeurMax: Infinity }),
    Object.assign({}, valid, { typeMesure: 'TEMPERATURE' }),
    Object.assign({}, valid, { actif: true }),
  ])('rejette une création non conforme : %j', async (body) => {
    await expect(validate(body, CreateThresholdDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([{ valeurMin: 55 }, { valeurMax: 110 }, { actif: false }])(
    'accepte un champ de PATCH : %j',
    async (body) => {
      await expect(validate(body, PatchThresholdDto)).resolves.toMatchObject(
        body,
      );
    },
  );

  it.each([
    { valeurMin: null },
    { valeurMax: '100' },
    { actif: null },
    { actif: 'true' },
    { typeMesure: 'PAS' },
    { patientId: 'autre' },
  ])('rejette un PATCH non conforme : %j', async (body) => {
    await expect(validate(body, PatchThresholdDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
