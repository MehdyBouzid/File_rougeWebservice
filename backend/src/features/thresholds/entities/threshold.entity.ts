import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { MeasurementType } from '../../../common/types/measurement-type.enum';
import { numericTransformer } from '../../../persistence/numeric.transformer';
import { Patient } from '../../patients/entities/patient.entity';

@Entity({ name: 'seuil', schema: 'public' })
@Check('chk_seuil_bornes', 'valeur_min <= valeur_max')
@Check(
  'chk_seuil_type_mesure',
  "type_mesure IN ('FREQUENCE_CARDIAQUE', 'SPO2', 'PAS')",
)
@Index('idx_seuil_patient', ['idPatient'])
@Index('uq_seuil_actif_patient_type', ['idPatient', 'typeMesure'], {
  unique: true,
  where: 'actif',
})
export class Threshold {
  @PrimaryColumn({
    name: 'id_seuil',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_seuil',
  })
  idSeuil!: string;

  @Column({ name: 'type_mesure', type: 'varchar', length: 20 })
  typeMesure!: MeasurementType;

  @Column({
    name: 'valeur_min',
    type: 'numeric',
    precision: 6,
    scale: 2,
    transformer: numericTransformer,
  })
  valeurMin!: number;

  @Column({
    name: 'valeur_max',
    type: 'numeric',
    precision: 6,
    scale: 2,
    transformer: numericTransformer,
  })
  valeurMax!: number;

  @Column({ name: 'actif', type: 'boolean', default: true })
  actif!: boolean;

  @Column({ name: 'id_patient', type: 'uuid' })
  idPatient!: string;

  @ManyToOne(() => Patient, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_patient',
    foreignKeyConstraintName: 'fk_seuil_patient',
  })
  patient!: Relation<Patient>;
}
