import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { utcTimestampTransformer } from '../../../persistence/utc-timestamp';
import { Caregiver } from '../../caregivers/entities/caregiver.entity';
import { Patient } from '../../patients/entities/patient.entity';

@Entity({ name: 'consentement', schema: 'public' })
@Index('idx_consentement_patient', ['idPatient'])
@Index('idx_consentement_soignant', ['idSoignant'])
export class Consent {
  @PrimaryColumn({
    name: 'id_consentement',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_consentement',
  })
  idConsentement!: string;

  @Column({
    name: 'date_debut',
    type: 'timestamp',
    nullable: true,
    transformer: utcTimestampTransformer,
  })
  dateDebut!: Date | null;

  @Column({
    name: 'date_fin',
    type: 'timestamp',
    nullable: true,
    transformer: utcTimestampTransformer,
  })
  dateFin!: Date | null;

  @Column({ name: 'id_patient', type: 'uuid' })
  idPatient!: string;

  @Column({ name: 'id_soignant', type: 'uuid' })
  idSoignant!: string;

  @ManyToOne(() => Patient, (patient) => patient.consents, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_patient',
    foreignKeyConstraintName: 'fk_consentement_patient',
  })
  patient!: Relation<Patient>;

  @ManyToOne(() => Caregiver, (caregiver) => caregiver.consents, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_soignant',
    foreignKeyConstraintName: 'fk_consentement_soignant',
  })
  soignant!: Relation<Caregiver>;
}
