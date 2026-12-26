import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Patient } from '../../patients/entities/patient.entity';

@Entity({ name: 'lot_mesure', schema: 'public' })
@Index('idx_lot_mesure_patient', ['idPatient'])
export class MeasurementBatch {
  @PrimaryColumn({
    name: 'batch_id',
    type: 'varchar',
    length: 255,
    primaryKeyConstraintName: 'pk_lot_mesure',
  })
  batchId!: string;

  @Column({ name: 'id_patient', type: 'uuid' })
  idPatient!: string;

  @Column({
    name: 'created_at',
    type: 'timestamptz',
    default: () => 'NOW()',
  })
  createdAt!: Date;

  @ManyToOne(() => Patient, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_patient',
    foreignKeyConstraintName: 'fk_lot_mesure_patient',
  })
  patient!: Relation<Patient>;
}
