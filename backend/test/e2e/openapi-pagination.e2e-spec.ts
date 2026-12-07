import { Controller, Get, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { buildPaginationLinks } from '../../src/common/http/pagination.util';
import type { AlertsRepository } from '../../src/features/alerts/repositories/alerts.repository';
import { AlertsService } from '../../src/features/alerts/services/alerts.service';
import type { CaregiversService } from '../../src/features/caregivers/services/caregivers.service';
import type { MeasurementsRepository } from '../../src/features/measurements/repositories/measurements.repository';
import { MeasurementsService } from '../../src/features/measurements/services/measurements.service';
import {
  PatientDto,
  type PatientPageDto,
} from '../../src/features/patients/dto/patient-response.dto';
import { configureHttp } from '../../src/main';

// Routes techniques de test uniquement : aucun Controller métier n'est modifié.
const reply = jest.fn<unknown, []>();

@Controller()
class PageProbeController {
  @Get('patients')
  patients() {
    return reply();
  }

  @Get('patients/:patientId/measurements')
  measurements() {
    return reply();
  }

  @Get('alerts')
  alerts() {
    return reply();
  }
}

const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';

function patientPage(): PatientPageDto {
  return {
    items: [
      new PatientDto({
        idPatient: PATIENT_ID,
        nom: null,
        prenom: null,
        dateNaissance: null,
      }),
    ],
    page: 0,
    size: 50,
    totalItems: 1,
    totalPages: 1,
    links: buildPaginationLinks('/patients', 0, 50, 1),
  };
}

// Services réels de Mesures et Alertes, avec un Repository simulé : aucune base.
function measurementPage(total = 3) {
  const measurements =
    total === 0
      ? []
      : [
          {
            horodatage: new Date('2026-11-19T10:00:00Z'),
            frequenceCardiaque: 75,
            spo2: 98,
            pas: 120,
          },
        ];
  const service = new MeasurementsService(
    {
      listForPatient: () => Promise.resolve([measurements, total]),
    } as unknown as MeasurementsRepository,
    {} as DataSource,
    {
      hasAccessToPatient: () => Promise.resolve(true),
    } as unknown as CaregiversService,
    {} as AlertsService,
  );
  return service.listPatientMeasurements(CAREGIVER_ID, PATIENT_ID, {
    startDate: '2026-11-01T00:00:00Z',
    page: 1,
    size: 1,
  });
}

function alertPage(total = 3) {
  const alerts =
    total === 0
      ? []
      : [
          {
            idAlerte: '33333333-3333-4333-8333-333333333333',
            horodatage: new Date('2026-11-19T10:00:00Z'),
            statut: 'ACTIVE',
            mesure: {
              idPatient: PATIENT_ID,
              patient: { nom: null, prenom: null },
            },
            seuil: { typeMesure: 'FREQUENCE_CARDIAQUE' },
          },
        ];
  const service = new AlertsService(
    {
      listAccessible: () => Promise.resolve([alerts, total]),
    } as unknown as AlertsRepository,
    {} as DataSource,
    {} as CaregiversService,
  );
  return service.listAlerts(CAREGIVER_ID, {
    patientId: PATIENT_ID,
    startDate: '2026-11-01T00:00:00Z',
    page: 1,
    size: 1,
  });
}

const envelope = ['items', 'page', 'size', 'totalItems', 'totalPages', 'links'];

describe('Validation OpenAPI de la pagination (bundle réel)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PageProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => reply.mockReset());

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => app.close());

  const send = async (path: string, body: object, status: number) => {
    reply.mockReturnValue(body);
    if (status === 500) {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    }
    return request(app.getHttpServer()).get(path).expect(status);
  };

  describe.each([
    {
      name: 'PatientPage',
      path: '/patients',
      produce: () => Promise.resolve<object>(patientPage()),
      invalidItem: { patientId: PATIENT_ID },
    },
    {
      name: 'MeasurementPage (service réel)',
      path: `/patients/${PATIENT_ID}/measurements`,
      produce: () => measurementPage() as Promise<object>,
      invalidItem: { horodatage: '2026-11-19T10:00:00Z' },
    },
    {
      name: 'AlertPage (service réel)',
      path: '/alerts',
      produce: () => alertPage() as Promise<object>,
      invalidItem: { alertId: 'alert-test' },
    },
  ])('$name', ({ path, produce, invalidItem }) => {
    it('accepte la page produite', async () => {
      const page = await produce();
      const response = await send(path, page, 200);
      expect(response.body).toEqual(JSON.parse(JSON.stringify(page)));
    });

    it.each(envelope)('exige la propriété %s', async (property) => {
      await send(path, { ...(await produce()), [property]: undefined }, 500);
    });

    it.each(['self', 'next', 'prev'])('exige links.%s', async (property) => {
      const page = patientPage();
      await send(
        path,
        {
          ...(await produce()),
          links: { ...page.links, [property]: undefined },
        },
        500,
      );
    });

    it('contrôle chaque élément de items', async () => {
      await send(path, { ...(await produce()), items: [invalidItem] }, 500);
    });
  });

  it.each([
    ['page négative', { page: -1 }],
    ['page non entière', { page: 0.5 }],
    ['size inférieur à 1', { size: 0 }],
    ['size supérieur à 100', { size: 101 }],
    ['totalItems négatif', { totalItems: -1 }],
    ['totalPages négatif', { totalPages: -1 }],
    ['items non tableau', { items: {} }],
    ['self null', { links: { self: null, next: null, prev: null } }],
  ])('bloque des métadonnées invalides : %s', async (_label, change) => {
    await send('/patients', { ...patientPage(), ...change }, 500);
  });

  it('accepte size à 100 et une page vide', async () => {
    await send(
      '/patients',
      {
        items: [],
        page: 0,
        size: 100,
        totalItems: 0,
        totalPages: 0,
        links: buildPaginationLinks('/patients', 0, 100, 0),
      },
      200,
    );
  });

  it.each([
    ['mesures', `/patients/${PATIENT_ID}/measurements`, measurementPage],
    ['alertes', '/alerts', alertPage],
  ])(
    'accepte une page vide du service réel des %s',
    async (_label, path, produce) => {
      const page = await produce(0);
      await send(path, page, 200);
      expect(page).toMatchObject({
        items: [],
        totalPages: 0,
        links: { next: null, prev: null },
      });
    },
  );

  it('conserve les filtres actifs dans les liens des services réels', async () => {
    const measurements = await measurementPage();
    const alerts = await alertPage();

    expect(measurements.links.next).toBe(
      `/patients/${PATIENT_ID}/measurements?startDate=2026-11-01T00%3A00%3A00Z&page=2&size=1`,
    );
    expect(alerts.links.prev).toBe(
      `/alerts?patientId=${PATIENT_ID}&startDate=2026-11-01T00%3A00%3A00Z&page=0&size=1`,
    );
  });
});
