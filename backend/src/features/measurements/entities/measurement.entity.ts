import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Patient } from '../../patients/entities/patient.entity';

// L'index (id_patient, horodatage DESC) de la migration n'est pas déclaré ici : @Index ne sait
// pas exprimer DESC. Il reste porté par la migration CreateMeasurements.
@Entity({ name: 'mesure', schema: 'public' })
@Check('chk_mesure_fc', 'frequence_cardiaque >= 0')
@Check('chk_mesure_pas', 'pas >= 0')
@Check('chk_mesure_spo2', 'spo2 >= 0 AND spo2 <= 100')
export class Measurement {
  @PrimaryColumn({
    name: 'id_mesure',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_mesure',
  })
  idMesure!: string;

  @Column({ name: 'horodatage', type: 'timestamptz' })
  horodatage!: Date;

  @Column({ name: 'frequence_cardiaque', type: 'smallint' })
  frequenceCardiaque!: number;

  @Column({ name: 'spo2', type: 'smallint' })
  spo2!: number;

  @Column({ name: 'pas', type: 'integer' })
  pas!: number;

  @Column({ name: 'id_patient', type: 'uuid' })
  idPatient!: string;

  @ManyToOne(() => Patient, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_patient',
    foreignKeyConstraintName: 'fk_mesure_patient',
  })
  patient!: Relation<Patient>;
}
