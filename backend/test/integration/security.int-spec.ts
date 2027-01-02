import { generateKeyPair, UnsecuredJWT } from 'jose';
import type { Response, Test } from 'supertest';
import { setupIntegrationTestContext } from './test-context';
import type { IntegrationTestContext } from './test-context';
import { WORLD_A, WORLD_B } from './test-database';
import { signTestToken } from './test-tokens';

// Références : docs/design.md, section 7 (matrice rôles × actions, codes 401, 403 et 404).

type Scope = 'montre' | 'patient' | 'soignant';
type Method = 'get' | 'post' | 'patch' | 'delete';

interface Operation {
  method: Method;
  path: string;
  scope: Scope;
  body?: object;
}

/** Lot de mesures minimal visant le patient donné. */
function measurementBatch(patientId: string): object {
  return {
    patientId: patientId,
    batchId: `lot-${patientId}`,
    measurements: [
      {
        horodatage: '2026-11-20T10:00:00Z',
        frequenceCardiaque: 75,
        spo2: 98,
        pas: 50,
      },
    ],
  };
}

const PATIENT_PATH = `/patients/${WORLD_A.patientId}`;
const THRESHOLD_PATH = `${PATIENT_PATH}/seuils/${WORLD_A.thresholdId}`;
const ALERT_PATH = `/alerts/${WORLD_A.alertId}`;

// Les treize routes métier, avec des objets du monde A et le scope que chacune exige.
const OPERATIONS: Operation[] = [
  {
    method: 'post',
    path: '/measurements',
    scope: 'montre',
    body: measurementBatch(WORLD_A.patientId),
  },
  { method: 'get', path: '/patients', scope: 'soignant' },
  { method: 'get', path: PATIENT_PATH, scope: 'soignant' },
  { method: 'get', path: `${PATIENT_PATH}/measurements`, scope: 'soignant' },
  { method: 'get', path: `${PATIENT_PATH}/seuils`, scope: 'soignant' },
  {
    method: 'post',
    path: `${PATIENT_PATH}/seuils`,
    scope: 'soignant',
    body: { typeMesure: 'SPO2', valeurMin: 90, valeurMax: 100 },
  },
  { method: 'get', path: THRESHOLD_PATH, scope: 'soignant' },
  {
    method: 'patch',
    path: THRESHOLD_PATH,
    scope: 'soignant',
    body: { valeurMax: 120 },
  },
  { method: 'get', path: '/alerts', scope: 'soignant' },
  { method: 'get', path: ALERT_PATH, scope: 'soignant' },
  {
    method: 'patch',
    path: ALERT_PATH,
    scope: 'soignant',
    body: { statut: 'TRAITEE' },
  },
  { method: 'get', path: '/patients/me/consents', scope: 'patient' },
  {
    method: 'delete',
    path: `/patients/me/consents/${WORLD_A.consentId}`,
    scope: 'patient',
  },
];

const SUB_A: Record<Scope, string> = {
  montre: WORLD_A.watchSub,
  patient: WORLD_A.patientSub,
  soignant: WORLD_A.caregiverSub,
};

interface ListBody {
  items: { patientId?: string; alertId?: string; consentId?: string }[];
  totalItems?: number;
}

/** Lit le corps d'une liste avec un type explicite. */
function readList(response: Response): ListBody {
  return response.body as ListBody;
}

/** Construit l'en-tête Authorization d'un jeton valide. */
async function bearer(sub: string, scopes: string): Promise<string> {
  return `Bearer ${await signTestToken({ sub: sub, scopes: scopes })}`;
}

/** Vérifie le statut et le format Problem Details d'un refus. */
function expectProblem(response: Response, status: number): void {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(
    /^application\/problem\+json/,
  );
  expect(response.body).toMatchObject({ status: status });
}

describe('Authentification et autorisation (PostgreSQL réel)', () => {
  const getContext = setupIntegrationTestContext();

  /** Prépare la requête d'une opération, sans en-tête Authorization. */
  function send(operation: Operation): Test {
    const pending = getContext().http[operation.method](operation.path);
    if (operation.body === undefined) {
      return pending;
    }
    return pending.send(operation.body);
  }

  /** Relève tout ce qu'une écriture refusée ne doit pas modifier. */
  function snapshot(context: IntegrationTestContext): Promise<unknown> {
    return context.dataSource.query(`
      SELECT
        (SELECT json_agg(s ORDER BY id_seuil) FROM seuil s) AS seuils,
        (SELECT json_agg(a ORDER BY id_alerte) FROM alerte a) AS alertes,
        (SELECT json_agg(c ORDER BY id_consentement) FROM consentement c) AS consentements,
        (SELECT count(*) FROM mesure) AS mesures,
        (SELECT count(*) FROM lot_mesure) AS lots
    `);
  }

  it('applique toutes les migrations du projet', async () => {
    await expect(getContext().dataSource.showMigrations()).resolves.toBe(false);
  });

  it('produit des jetons pour deux utilisateurs différents et un utilisateur sans le rôle requis', async () => {
    const { http } = getContext();
    const caregiverA = await bearer(WORLD_A.caregiverSub, 'soignant');
    const caregiverB = await bearer(WORLD_B.caregiverSub, 'soignant');
    const patientA = await bearer(WORLD_A.patientSub, 'patient');

    const pageA = await http.get('/patients').set('Authorization', caregiverA);
    const pageB = await http.get('/patients').set('Authorization', caregiverB);
    const refused = await http.get('/patients').set('Authorization', patientA);

    expect(pageA.status).toBe(200);
    expect(readList(pageA).items).toHaveLength(1);
    expect(readList(pageA).items[0].patientId).toBe(WORLD_A.patientId);
    expect(pageB.status).toBe(200);
    expect(readList(pageB).items[0].patientId).toBe(WORLD_B.patientId);
    expectProblem(refused, 403);
  });

  describe('401 : jeton absent ou invalide', () => {
    it.each(OPERATIONS)('sans jeton : $method $path', async (operation) => {
      const before = await snapshot(getContext());

      const response = await send(operation);

      expectProblem(response, 401);
      expect(response.headers['www-authenticate']).toBe('Bearer');
      await expect(snapshot(getContext())).resolves.toEqual(before);
    });

    const validClaims = { sub: WORLD_A.caregiverSub, scopes: 'soignant' };
    const invalidTokens: [string, () => Promise<string>][] = [
      ['la valeur abc', () => Promise.resolve('abc')],
      [
        'alg none',
        () =>
          Promise.resolve(
            new UnsecuredJWT({ scope: 'soignant' })
              .setSubject(WORLD_A.caregiverSub)
              .setIssuer(String(process.env.AUTH_JWT_ISSUER))
              .setAudience(String(process.env.AUTH_JWT_AUDIENCE))
              .setExpirationTime('5m')
              .encode(),
          ),
      ],
      [
        'une signature par une autre clé',
        async () => {
          const otherKeyPair = await generateKeyPair('RS256');
          return signTestToken(validClaims, otherKeyPair.privateKey);
        },
      ],
      [
        'un jeton expiré',
        () => signTestToken({ ...validClaims, exp: 1_000_000 }),
      ],
      [
        'une autre audience',
        () => signTestToken({ ...validClaims, aud: 'autre-api' }),
      ],
      [
        'un autre émetteur',
        () =>
          signTestToken({ ...validClaims, iss: 'https://autre.example.test' }),
      ],
      [
        'un sub sans identité en base',
        () => signTestToken({ ...validClaims, sub: 'inconnu' }),
      ],
      [
        'des scopes cumulés',
        () => signTestToken({ ...validClaims, scopes: 'soignant patient' }),
      ],
    ];

    it.each(invalidTokens)('refuse %s', async (_label, createToken) => {
      const response = await getContext()
        .http.get('/patients')
        .set('Authorization', `Bearer ${await createToken()}`);

      expectProblem(response, 401);
      expect(response.headers['www-authenticate']).toBe(
        'Bearer error="invalid_token"',
      );
    });

    it('refuse un jeton encore valide dès que son identité est supprimée', async () => {
      const { http, dataSource } = getContext();
      const caregiverA = await bearer(WORLD_A.caregiverSub, 'soignant');
      await http.get('/patients').set('Authorization', caregiverA).expect(200);

      await dataSource.query(
        'DELETE FROM identite_authentification WHERE sub = $1',
        [WORLD_A.caregiverSub],
      );

      const response = await http
        .get('/patients')
        .set('Authorization', caregiverA);
      expectProblem(response, 401);
    });
  });

  describe('403 : scope ou rôle insuffisant (BFLA)', () => {
    const forbiddenCalls: (Operation & { caller: Scope })[] = [];
    for (const operation of OPERATIONS) {
      for (const caller of ['montre', 'patient', 'soignant'] as const) {
        if (caller !== operation.scope) {
          forbiddenCalls.push({ ...operation, caller: caller });
        }
      }
    }

    it.each(forbiddenCalls)(
      '$caller ne peut pas appeler $method $path',
      async (call) => {
        const before = await snapshot(getContext());

        const response = await send(call).set(
          'Authorization',
          await bearer(SUB_A[call.caller], call.caller),
        );

        expectProblem(response, 403);
        expect(response.headers['www-authenticate']).toBe(
          'Bearer error="insufficient_scope"',
        );
        await expect(snapshot(getContext())).resolves.toEqual(before);
      },
    );

    it('refuse un scope que le type enregistré en base ne permet pas', async () => {
      const response = await getContext()
        .http.get('/patients')
        .set('Authorization', await bearer(WORLD_A.patientSub, 'soignant'));

      expectProblem(response, 403);
    });
  });

  describe('404 : objet d’un autre utilisateur (BOLA)', () => {
    const objectOperations: Operation[] = [];
    for (const operation of OPERATIONS) {
      const targetsObject =
        operation.path.includes(WORLD_A.patientId) ||
        operation.path.includes(WORLD_A.alertId) ||
        operation.path.includes(WORLD_A.consentId) ||
        operation.path === '/measurements';
      if (targetsObject) {
        objectOperations.push(operation);
      }
    }
    const SUB_B: Record<Scope, string> = {
      montre: WORLD_B.watchSub,
      patient: WORLD_B.patientSub,
      soignant: WORLD_B.caregiverSub,
    };

    it.each(objectOperations)(
      'B ne peut pas atteindre l’objet de A : $method $path',
      async (operation) => {
        const before = await snapshot(getContext());

        const response = await send(operation)
          .set(
            'Authorization',
            await bearer(SUB_B[operation.scope], operation.scope),
          )
          .set('If-Match', '*');

        expectProblem(response, 404);
        await expect(snapshot(getContext())).resolves.toEqual(before);
      },
    );

    it('refuse le seuil de A présenté sous le patient de B, en lecture et en écriture', async () => {
      const { http } = getContext();
      const caregiverB = await bearer(WORLD_B.caregiverSub, 'soignant');
      const crossPath = `/patients/${WORLD_B.patientId}/seuils/${WORLD_A.thresholdId}`;
      const before = await snapshot(getContext());

      const read = await http.get(crossPath).set('Authorization', caregiverB);
      const write = await http
        .patch(crossPath)
        .set('Authorization', caregiverB)
        .set('If-Match', '*')
        .send({ valeurMax: 120 });

      expectProblem(read, 404);
      expectProblem(write, 404);
      await expect(snapshot(getContext())).resolves.toEqual(before);
    });

    it('laisse chaque propriétaire accéder à ses objets', async () => {
      const { http } = getContext();
      const caregiverB = await bearer(WORLD_B.caregiverSub, 'soignant');
      const patientB = await bearer(WORLD_B.patientSub, 'patient');
      const watchB = await bearer(WORLD_B.watchSub, 'montre');

      await http
        .get(`/alerts/${WORLD_B.alertId}`)
        .set('Authorization', caregiverB)
        .expect(200);
      await http
        .patch(`/alerts/${WORLD_B.alertId}`)
        .set('Authorization', caregiverB)
        .send({ statut: 'TRAITEE' })
        .expect(200);
      await http
        .post('/measurements')
        .set('Authorization', watchB)
        .send(measurementBatch(WORLD_B.patientId))
        .expect(201);
      await http
        .delete(`/patients/me/consents/${WORLD_B.consentId}`)
        .set('Authorization', patientB)
        .expect(204);
    });

    it('ne liste que ses objets, quel que soit le filtre', async () => {
      const { http } = getContext();
      const caregiverB = await bearer(WORLD_B.caregiverSub, 'soignant');
      const patientB = await bearer(WORLD_B.patientSub, 'patient');

      const patients = await http
        .get('/patients')
        .set('Authorization', caregiverB);
      const alerts = await http.get('/alerts').set('Authorization', caregiverB);
      const filtered = await http
        .get('/alerts')
        .query({ patientId: WORLD_A.patientId })
        .set('Authorization', caregiverB);
      const consents = await http
        .get('/patients/me/consents')
        .set('Authorization', patientB);

      expect(readList(patients).totalItems).toBe(1);
      expect(readList(alerts).items).toHaveLength(1);
      expect(readList(alerts).items[0].alertId).toBe(WORLD_B.alertId);
      expect(filtered.body).toMatchObject({ items: [], totalItems: 0 });
      expect(readList(consents).items).toHaveLength(1);
      expect(readList(consents).items[0].consentId).toBe(WORLD_B.consentId);
    });
  });

  describe('Consentement vérifié à chaque accès', () => {
    const caregiverPatientOperations: Operation[] = [];
    for (const operation of OPERATIONS) {
      const isCaregiverObject =
        operation.scope === 'soignant' &&
        (operation.path.includes(WORLD_A.patientId) ||
          operation.path.includes(WORLD_A.alertId));
      if (isCaregiverObject) {
        caregiverPatientOperations.push(operation);
      }
    }

    it.each(caregiverPatientOperations)(
      'après retrait par le patient : $method $path répond 404',
      async (operation) => {
        const { http } = getContext();
        const caregiverA = await bearer(WORLD_A.caregiverSub, 'soignant');
        await http
          .get(PATIENT_PATH)
          .set('Authorization', caregiverA)
          .expect(200);
        await http
          .delete(`/patients/me/consents/${WORLD_A.consentId}`)
          .set('Authorization', await bearer(WORLD_A.patientSub, 'patient'))
          .expect(204);
        const before = await snapshot(getContext());

        const response = await send(operation)
          .set('Authorization', caregiverA)
          .set('If-Match', '*');

        expectProblem(response, 404);
        await expect(snapshot(getContext())).resolves.toEqual(before);
      },
    );

    it('vide les listes du soignant après retrait', async () => {
      const { http, dataSource } = getContext();
      await dataSource.query(
        "UPDATE consentement SET date_fin = '2026-02-01' WHERE id_consentement = $1",
        [WORLD_A.consentId],
      );
      const caregiverA = await bearer(WORLD_A.caregiverSub, 'soignant');

      const patients = await http
        .get('/patients')
        .set('Authorization', caregiverA);
      const alerts = await http.get('/alerts').set('Authorization', caregiverA);

      expect(readList(patients).items).toEqual([]);
      expect(readList(alerts).items).toEqual([]);
    });
  });
});
