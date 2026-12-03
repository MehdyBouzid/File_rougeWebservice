import { BadRequestException } from '@nestjs/common';
import { ListAlertsQueryDto } from '../../../../src/features/alerts/dto/list-alerts-query.dto';
import { ListMeasurementsQueryDto } from '../../../../src/features/measurements/dto/list-measurements-query.dto';
import { createGlobalValidationPipe } from '../../../../src/validation.pipe';

const MAX_PAGE = Math.floor(Number.MAX_SAFE_INTEGER / 100);

describe.each([ListMeasurementsQueryDto, ListAlertsQueryDto])(
  'Pagination sûre — %p',
  (metatype) => {
    const pipe = createGlobalValidationPipe();

    it('accepte la dernière page dont le décalage reste exact', async () => {
      await expect(
        pipe.transform(
          { page: String(MAX_PAGE), size: '100' },
          { type: 'query', metatype },
        ),
      ).resolves.toMatchObject({ page: MAX_PAGE, size: 100 });
      expect(Number.isSafeInteger(MAX_PAGE * 100)).toBe(true);
    });

    it.each([String(MAX_PAGE + 1), '9007199254740992', '1e100', '-1', '1.5'])(
      'refuse une page invalide ou trop grande : %s',
      async (page) => {
        await expect(
          pipe.transform({ page, size: '100' }, { type: 'query', metatype }),
        ).rejects.toThrow(BadRequestException);
      },
    );
  },
);
