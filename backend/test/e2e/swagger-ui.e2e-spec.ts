import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from 'js-yaml';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureHttp } from '../../src/main';

// js-yaml est installé sans ses types : la signature utilisée est déclarée ici.
const parseYaml = load as (content: string) => unknown;
const BUNDLE_PATH = resolve(__dirname, '../../../openapi/openapi.bundle.yaml');

describe('Swagger UI sur /docs', () => {
  const initialNodeEnvironment = process.env.NODE_ENV;
  let app: INestApplication<App>;

  /** Démarre une application sans module métier, avec la configuration HTTP réelle. */
  async function startApplication(nodeEnvironment: string): Promise<void> {
    process.env.NODE_ENV = nodeEnvironment;
    const testingModule = await Test.createTestingModule({}).compile();
    app = testingModule.createNestApplication();
    configureHttp(app);
    await app.init();
  }

  afterEach(async () => {
    process.env.NODE_ENV = initialNodeEnvironment;
    await app.close();
  });

  it('sert la page et ses fichiers depuis l’API en développement', async () => {
    await startApplication('development');

    await request(app.getHttpServer())
      .get('/docs')
      .expect(301)
      .expect('Location', '/docs/');
    const page = await request(app.getHttpServer()).get('/docs/').expect(200);
    await request(app.getHttpServer())
      .get('/docs/swagger-ui-bundle.js')
      .expect(200);

    expect(page.text).toContain('id="swagger-ui"');
    expect(page.text).not.toMatch(/(src|href)=["']https?:/);
  });

  it('affiche le contrat du bundle, avec la seule origine courante comme serveur', async () => {
    await startApplication('development');

    const script = await request(app.getHttpServer())
      .get('/docs/swagger-ui-init.js')
      .expect(200);
    const optionsMatch = /var options = (\{[\s\S]*?\n\});/.exec(script.text);
    if (optionsMatch === null) {
      throw new Error('Options Swagger UI introuvables.');
    }
    const options = JSON.parse(optionsMatch[1]) as {
      swaggerDoc: Record<string, unknown>;
      customOptions: Record<string, unknown>;
    };
    const expectedDocument = parseYaml(
      readFileSync(BUNDLE_PATH, 'utf8'),
    ) as Record<string, unknown>;
    expectedDocument.servers = [{ url: '/' }];

    expect(options.swaggerDoc).toEqual(expectedDocument);
    expect(options.customOptions).toEqual({ validatorUrl: null });
  });

  it.each(['production', 'test', 'Development', ''])(
    'n’expose rien quand NODE_ENV vaut « %s »',
    async (nodeEnvironment) => {
      await startApplication(nodeEnvironment);

      await request(app.getHttpServer()).get('/docs').expect(404);
      await request(app.getHttpServer()).get('/docs/').expect(404);
      await request(app.getHttpServer())
        .get('/docs/swagger-ui-init.js')
        .expect(404);
    },
  );
});
