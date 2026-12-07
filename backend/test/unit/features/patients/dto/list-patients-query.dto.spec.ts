import { BadRequestException } from '@nestjs/common';
import { ListPatientsQueryDto } from '../../../../../src/features/patients/dto/list-patients-query.dto';
import { createGlobalValidationPipe } from '../../../../../src/validation.pipe';

describe('ListPatientsQueryDto', () => {
  const pipe = createGlobalValidationPipe();
  const validate = (query: object): Promise<ListPatientsQueryDto> =>
    pipe.transform(query, {
      type: 'query',
      metatype: ListPatientsQueryDto,
    }) as Promise<ListPatientsQueryDto>;

  it('accepte une requête sans paramètre', async () => {
    await expect(validate({})).resolves.toEqual({});
  });

  it('convertit les paramètres entiers aux bornes autorisées', async () => {
    await expect(validate({ page: '0', size: '1' })).resolves.toEqual({
      page: 0,
      size: 1,
    });
    await expect(validate({ page: '3', size: '100' })).resolves.toEqual({
      page: 3,
      size: 100,
    });
  });

  it.each([
    ['page négative', { page: '-1' }],
    ['page décimale', { page: '1.5' }],
    ['page non numérique', { page: 'deux' }],
    ['page répétée', { page: ['0', '1'] }],
    ['page démesurée', { page: '1000000000000000000000' }],
    ['size nul', { size: '0' }],
    ['size supérieur à 100', { size: '101' }],
    ['paramètre inconnu', { patientId: 'patient-test' }],
    ['tri demandé par le client', { sort: 'nom' }],
  ])('refuse : %s', async (_label, query) => {
    await expect(validate(query)).rejects.toThrow(BadRequestException);
  });
});
