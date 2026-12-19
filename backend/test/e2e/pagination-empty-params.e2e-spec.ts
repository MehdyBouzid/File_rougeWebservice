import { Controller, Get, type INestApplication, Query } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
} from '../../src/common/http/pagination-query.dto';
import { buildPaginationLinks } from '../../src/common/http/pagination.util';
import { ListAlertsQueryDto } from '../../src/features/alerts/dto/list-alerts-query.dto';
import { ListMeasurementsQueryDto } from '../../src/features/measurements/dto/list-measurements-query.dto';
import { ListPatientsQueryDto } from '../../src/features/patients/dto/list-patients-query.dto';
import { configureHttp } from '../../src/main';

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

// Routes techniques de test : les DTO de requête sont les vrais DTO métier,
// la réponse est une page vide valide qui renvoie page/size effectivement retenus.
function emptyPage(path: string, page?: number, size?: number) {
  const p = page ?? DEFAULT_PAGE;
  const s = size ?? DEFAULT_PAGE_SIZE;
  return {
    items: [],
    page: p,
    size: s,
    totalItems: 0,
    totalPages: 0,
    links: buildPaginationLinks(path, p, s, 0),
  };
}

@Controller()
class PaginationProbeController {
  @Get('patients')
  patients(@Query() query: ListPatientsQueryDto) {
    return emptyPage('/patients', query.page, query.size);
  }

  @Get('patients/:patientId/measurements')
  measurements(@Query() query: ListMeasurementsQueryDto) {
    return emptyPage(
      `/patients/${PATIENT_ID}/measurements`,
      query.page,
      query.size,
    );
  }

  @Get('alerts')
  alerts(@Query() query: ListAlertsQueryDto) {
    return emptyPage('/alerts', query.page, query.size);
  }
}

const LISTS = [
  ['patients', '/patients'],
  ['mesures d’un patient', `/patients/${PATIENT_ID}/measurements`],
  ['alertes', '/alerts'],
] as const;

interface ProblemDetailsBody {
  detail: unknown;
  errors: unknown;
}

describe('Pagination : paramètres vides et limites (contrat OpenAPI)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PaginationProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  afterAll(async () => app.close());

  const get = (url: string) => request(app.getHttpServer()).get(url);

  async function expectBadRequest(url: string) {
    const response = await get(url).expect(400);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.body).toMatchObject({
      type: 'https://veillo.local/errors/validation',
      title: 'Données invalides',
      status: 400,
    });
    const problemDetails = response.body as ProblemDetailsBody;
    expect(typeof problemDetails.detail).toBe('string');
    expect(Array.isArray(problemDetails.errors)).toBe(true);
    const text = JSON.stringify(response.body);
    expect(text).not.toMatch(/stack|node_modules|\bat\s.+\(.*:\d+:\d+\)/i);
    return response;
  }

  describe.each(LISTS)('%s', (_name, path) => {
    it.each(['?page=', '?size=', '?page=&size='])(
      'refuse un paramètre vide %s en 400 problem+json',
      async (query) => {
        await expectBadRequest(`${path}${query}`);
      },
    );

    it('applique page 0 et size 50 quand les paramètres sont absents', async () => {
      const response = await get(path).expect(200);
      expect(response.body).toMatchObject({
        page: 0,
        size: 50,
        items: [],
      });
    });

    it.each([
      ['?page=0&size=1', 0, 1],
      ['?size=100', 0, 100],
      ['?page=2', 2, 50],
    ])('accepte %s en 200', async (query, page, size) => {
      const response = await get(`${path}${query}`).expect(200);
      expect(response.body).toMatchObject({ page, size });
    });

    it.each(['?page=abc', '?page=-1', '?size=0', '?size=101', '?size=abc'])(
      'refuse %s en 400 (non-régression)',
      async (query) => {
        await expectBadRequest(`${path}${query}`);
      },
    );
  });

  // Cas limites : le contrat dit « integer » ; on vérifie la conformité, sans adapter l'assertion.
  describe.each(LISTS)('%s : cas limites', (_name, path) => {
    it.each([
      ['espace seul (%20)', '?page=%20'],
      ['décimal 1.5', '?page=1.5'],
      ['notation 1e2', '?page=1e2'],
      ['chaîne null', '?page=null'],
      ['size décimal 1.5', '?size=1.5'],
      ['size espace seul', '?size=%20'],
    ])('refuse %s en 400', async (_label, query) => {
      await expectBadRequest(`${path}${query}`);
    });

    it('refuse un paramètre répété ?page=1&page=2 en 400', async () => {
      await expectBadRequest(`${path}?page=1&page=2`);
    });
  });
});
