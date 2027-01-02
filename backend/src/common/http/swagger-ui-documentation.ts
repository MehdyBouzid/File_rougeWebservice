import type { INestApplication } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import * as swaggerUi from 'swagger-ui-express';

// js-yaml est installé sans ses types : la signature utilisée est déclarée ici.
const parseYaml = load as (content: string) => unknown;

/** Publie le contrat OpenAPI existant dans Swagger UI sur `/docs`, en développement uniquement. */
export class SwaggerUiDocumentation {
  private readonly apiSpecPath: string;
  private readonly isEnabled: boolean;

  constructor(apiSpecPath: string, nodeEnvironment: string | undefined) {
    this.apiSpecPath = apiSpecPath;
    this.isEnabled = nodeEnvironment === 'development';
  }

  /** Monte l'interface et ses fichiers statiques ; hors développement, aucune route n'est créée. */
  register(app: INestApplication): void {
    if (!this.isEnabled) {
      return;
    }

    const document = this.loadDocument();
    const page = swaggerUi.setup(document, {
      // Désactive le validateur en ligne de Swagger UI : aucun appel hors de l'API.
      swaggerOptions: { validatorUrl: null },
    });
    app.use('/docs', swaggerUi.serve, page);
  }

  /** Lit le bundle et remplace en mémoire ses serveurs par l'origine de la page, pour « Try it out ». */
  private loadDocument(): Record<string, unknown> {
    const bundle = parseYaml(readFileSync(this.apiSpecPath, 'utf8'));
    if (typeof bundle !== 'object' || bundle === null) {
      throw new Error('Le bundle OpenAPI doit être un objet.');
    }

    const document = bundle as Record<string, unknown>;
    document.servers = [{ url: '/' }];
    return document;
  }
}
