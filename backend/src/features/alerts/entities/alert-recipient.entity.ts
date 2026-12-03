import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Caregiver } from '../../caregivers/entities/caregiver.entity';
import { Alert } from './alert.entity';

// Table de jointure RECEVOIR du MLD : destinataires d’une alerte, sans attribut supplémentaire.
@Entity({ name: 'recevoir', schema: 'public' })
@Index('idx_recevoir_alerte', ['idAlerte'])
export class AlertRecipient {
  @PrimaryColumn({
    name: 'id_soignant',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_recevoir',
  })
  idSoignant!: string;

  @PrimaryColumn({
    name: 'id_alerte',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_recevoir',
  })
  idAlerte!: string;

  @ManyToOne(() => Caregiver, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_soignant',
    foreignKeyConstraintName: 'fk_recevoir_soignant',
  })
  soignant!: Relation<Caregiver>;

  @ManyToOne(() => Alert, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_alerte',
    foreignKeyConstraintName: 'fk_recevoir_alerte',
  })
  alerte!: Relation<Alert>;
}
