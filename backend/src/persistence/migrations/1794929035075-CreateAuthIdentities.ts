import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuthIdentities1794929035075 implements MigrationInterface {
  /**
   * Crée la table technique IDENTITE_AUTHENTIFICATION : elle associe le sub d'un jeton à un patient
   * (MONTRE, PATIENT) ou à un soignant (SOIGNANT).
   */
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Prérequis : PATIENT et SOIGNANT.
    await queryRunner.query(`
      CREATE TABLE public.identite_authentification (
        sub VARCHAR(255) NOT NULL,
        type VARCHAR(8) NOT NULL,
        id_patient UUID,
        id_soignant UUID,
        CONSTRAINT pk_identite_authentification PRIMARY KEY (sub),
        CONSTRAINT chk_identite_authentification_type
          CHECK (type IN ('MONTRE', 'PATIENT', 'SOIGNANT')),
        CONSTRAINT chk_identite_authentification_cible CHECK (
          (type IN ('MONTRE', 'PATIENT') AND id_patient IS NOT NULL AND id_soignant IS NULL)
          OR (type = 'SOIGNANT' AND id_soignant IS NOT NULL AND id_patient IS NULL)
        ),
        CONSTRAINT fk_identite_authentification_patient FOREIGN KEY (id_patient)
          REFERENCES public.patient (id_patient)
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT fk_identite_authentification_soignant FOREIGN KEY (id_soignant)
          REFERENCES public.soignant (id_soignant)
          ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE INDEX idx_identite_authentification_patient
        ON public.identite_authentification (id_patient)
    `);

    await queryRunner.query(`
      CREATE INDEX idx_identite_authentification_soignant
        ON public.identite_authentification (id_soignant)
    `);
  }

  /** Supprime la table IDENTITE_AUTHENTIFICATION. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE public.identite_authentification');
  }
}
