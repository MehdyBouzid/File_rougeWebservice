import { Controller, Get, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  ConsentDto,
  type ConsentListDto,
} from '../../src/features/consents/dto/consent-response.dto';
import { configureHttp } from '../../src/main';

// Route technique de test uniquement : aucun Controller métier n'est modifié.
const reply = jest.fn<unknown, []>();

@Controller()
class ConsentProbeController {
  @Get('patients/me/consents')
  consents() {
    return reply();
  }
}

// Représentation validée ; la règle temporelle est testée séparément dans le Service.
const consent = new ConsentDto(
  {
    idConsentement: 'consent-test',
    dateDebut: new Date('2026-11-01T10:00:00Z'),
    dateFin: null,
    soignant: { idSoignant: 'soignant-test', nom: 'Durand', prenom: 'Alex' },
  },
  'ACTIF',
);
const caregiver = consent.soignant;
const list: ConsentListDto = { items: [consent] };

describe('Validation OpenAPI des consentements (bundle réel)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ConsentProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => reply.mockReset());

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => app.close());

  it.each<[string, object]>([
    ['un consentement', list],
    ['une liste vide', { items: [] }],
    [
      'dates nulles et état inactif',
      {
        items: [
          Object.assign({}, consent, {
            dateDebut: null,
            dateFin: null,
            etat: 'INACTIF',
          }),
        ],
      },
    ],
    [
      'un soignant sans nom ni prénom',
      {
        items: [
          Object.assign({}, consent, {
            soignant: Object.assign({}, caregiver, { nom: null, prenom: null }),
          }),
        ],
      },
    ],
  ])('accepte %s', async (_label, body) => {
    reply.mockReturnValue(body);
    const response = await request(app.getHttpServer())
      .get('/patients/me/consents')
      .expect(200);
    expect(response.body).toEqual(JSON.parse(JSON.stringify(body)));
  });

  // `undefined` retire la clé lors de la sérialisation JSON.
  const withConsent = (change: object) => ({
    items: [Object.assign({}, consent, change)],
  });
  const withCaregiver = (change: object) => {
    const changedCaregiver = Object.assign({}, caregiver, change);
    return withConsent({ soignant: changedCaregiver });
  };

  it.each<[string, object]>([
    ['tableau nu sans items', [consent]],
    ['items absent', {}],
    ['consentId absent', withConsent({ consentId: undefined })],
    ['soignant absent', withConsent({ soignant: undefined })],
    ['soignant null', withConsent({ soignant: null })],
    ['dateDebut absente', withConsent({ dateDebut: undefined })],
    ['dateFin absente', withConsent({ dateFin: undefined })],
    ['etat absent', withConsent({ etat: undefined })],
    ['état inconnu', withConsent({ etat: 'RETIRE' })],
    ['état null', withConsent({ etat: null })],
    ['date sans heure', withConsent({ dateDebut: '2026-11-01' })],
    ['date numérique', withConsent({ dateFin: 42 })],
    ['soignantId absent', withCaregiver({ soignantId: undefined })],
    ['nom absent', withCaregiver({ nom: undefined })],
    ['prenom absent', withCaregiver({ prenom: undefined })],
    ['nom numérique', withCaregiver({ nom: 42 })],
    ['e-mail exposé', withCaregiver({ email: 'soignant@example.test' })],
    ['spécialité exposée', withCaregiver({ specialite: 'Cardiologie' })],
    ['relation du soignant exposée', withCaregiver({ suivis: [] })],
    ['patient exposé', withConsent({ patientId: 'patient-test' })],
  ])('bloque : %s', async (_label, body) => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    reply.mockReturnValue(body);
    await request(app.getHttpServer())
      .get('/patients/me/consents')
      .expect(500)
      .expect('Content-Type', /application\/problem\+json/);
  });
});
