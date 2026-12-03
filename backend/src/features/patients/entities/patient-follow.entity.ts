import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Caregiver } from '../../caregivers/entities/caregiver.entity';
import { Patient } from './patient.entity';

// Table de jointure SUIVRE du MLD, sans attribut métier supplémentaire.
@Entity({ name: 'suivre', schema: 'public' })
@Index('idx_suivre_soignant', ['idSoignant'])
export class PatientFollow {
  @PrimaryColumn({
    name: 'id_patient',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_suivre',
  })
  idPatient!: string;

  @PrimaryColumn({
    name: 'id_soignant',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_suivre',
  })
  idSoignant!: string;

  @ManyToOne(() => Patient, (patient) => patient.suivis, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_patient',
    foreignKeyConstraintName: 'fk_suivre_patient',
  })
  patient!: Relation<Patient>;

  @ManyToOne(() => Caregiver, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_soignant',
    foreignKeyConstraintName: 'fk_suivre_soignant',
  })
  soignant!: Relation<Caregiver>;
}
