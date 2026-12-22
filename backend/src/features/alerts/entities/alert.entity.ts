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
import { numericTransformer } from '../../../persistence/numeric.transformer';
import { Measurement } from '../../measurements/entities/measurement.entity';
import { Threshold } from '../../thresholds/entities/threshold.entity';

export enum AlertStatus {
  ACTIVE = 'ACTIVE',
  TRAITEE = 'TRAITEE',
}

// L'index (statut, horodatage DESC) de la migration n'est pas déclaré ici : @Index ne sait pas
// exprimer DESC. Il reste porté par la migration CreateAlerts.
@Entity({ name: 'alerte', schema: 'public' })
@Check('chk_alerte_statut', "statut IN ('ACTIVE', 'TRAITEE')")
@Index('idx_alerte_mesure', ['idMesure'])
@Index('idx_alerte_seuil', ['idSeuil'])
export class Alert {
  @PrimaryColumn({
    name: 'id_alerte',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_alerte',
  })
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
