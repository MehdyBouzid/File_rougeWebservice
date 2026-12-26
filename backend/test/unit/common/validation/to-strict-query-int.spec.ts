import { BadRequestException } from '@nestjs/common';
import { ListPatientsQueryDto } from '../../../../src/features/patients/dto/list-patients-query.dto';
import { toStrictQueryInt } from '../../../../src/common/validation/validation.utils';
import { createGlobalValidationPipe } from '../../../../src/validation.pipe';

describe('toStrictQueryInt', () => {
  it.each([undefined, null])(
    'traite un paramètre absent (%p) comme non renseigné',
    (value) => {
      expect(toStrictQueryInt({ value })).toBeUndefined();
    },
  );

  it('conserve la chaîne vide pour que la validation la refuse', () => {
    expect(toStrictQueryInt({ value: '' })).toBe('');
  });

  it.each([
    ['0', 0],
    ['-1', -1],
    ['42', 42],
    [' 7 ', 7],
  ])('convertit la chaîne entière %p en nombre', (value, expected) => {
    expect(toStrictQueryInt({ value })).toBe(expected);
  });

  it('laisse une chaîne non entière telle quelle', () => {
    expect(toStrictQueryInt({ value: 'abc' })).toBe('abc');
  });
});

describe('PaginationQueryDto (via ListPatientsQueryDto)', () => {
  const pipe = createGlobalValidationPipe();
  const transform = (query: Record<string, string>) =>
    pipe.transform(query, { type: 'query', metatype: ListPatientsQueryDto });

  it('accepte des paramètres absents', async () => {
    await expect(transform({})).resolves.toMatchObject({});
  });

  it.each([
    ['page', '0', { page: 0 }],
    ['size', '1', { size: 1 }],
    ['size', '100', { size: 100 }],
  ])('accepte %s=%s', async (name, value, expected) => {
    await expect(transform({ [name]: value })).resolves.toMatchObject(expected);
  });

  it.each([
    ['page', ''],
    ['size', ''],
    ['page', 'abc'],
    ['size', 'abc'],
    ['page', '-1'],
    ['size', '0'],
    ['size', '101'],
  ])('refuse en 400 %s=%p', async (name, value) => {
    await expect(transform({ [name]: value })).rejects.toThrow(
      BadRequestException,
    );
  });
});
