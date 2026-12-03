import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Patient } from '../../patients/entities/patient.entity';

@Entity({ name: 'mesure', schema: 'public' })
export class Measurement {
  @PrimaryColumn({ name: 'id_mesure', type: 'uuid' })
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
