import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { numericTransformer } from '../../../persistence/numeric.transformer';
import { Measurement } from '../../measurements/entities/measurement.entity';
import { Threshold } from '../../thresholds/entities/threshold.entity';

export enum AlertStatus {
  ACTIVE = 'ACTIVE',
  TRAITEE = 'TRAITEE',
}

@Entity({ name: 'alerte', schema: 'public' })
export class Alert {
  @PrimaryColumn({ name: 'id_alerte', type: 'uuid' })
  idAlerte!: string;

  @Column({
    name: 'horodatage',
    type: 'timestamptz',
    default: () => 'NOW()',
  })
  horodatage!: Date;

  @Column({
    name: 'valeur_seuil',
    type: 'numeric',
    precision: 6,
    scale: 2,
    transformer: numericTransformer,
  })
  valeurSeuil!: number;

  @Column({
    name: 'statut',
    type: 'varchar',
    length: 20,
    default: AlertStatus.ACTIVE,
  })
  statut!: AlertStatus;

  @Column({ name: 'id_mesure', type: 'uuid' })
  idMesure!: string;

  @Column({ name: 'id_seuil', type: 'uuid' })
  idSeuil!: string;

  @ManyToOne(() => Measurement, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_mesure',
    foreignKeyConstraintName: 'fk_alerte_mesure',
  })
  mesure!: Relation<Measurement>;

  @ManyToOne(() => Threshold, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_seuil',
    foreignKeyConstraintName: 'fk_alerte_seuil',
  })
  seuil!: Relation<Threshold>;
}
