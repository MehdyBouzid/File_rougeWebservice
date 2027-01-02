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
import { Caregiver } from '../../caregivers/entities/caregiver.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { AuthIdentityType } from '../enums/auth-identity-type.enum';

// Association du sub d'un jeton à un patient ou à un soignant (docs/design.md, section 7).
// Le schéma appartient à la migration CreateAuthIdentities : les contraintes sont reprises ici pour le modèle.
@Entity({ name: 'identite_authentification', schema: 'public' })
@Check(
  'chk_identite_authentification_type',
  "type IN ('MONTRE', 'PATIENT', 'SOIGNANT')",
)
@Check(
  'chk_identite_authentification_cible',
  "(type IN ('MONTRE', 'PATIENT') AND id_patient IS NOT NULL AND id_soignant IS NULL) OR (type = 'SOIGNANT' AND id_soignant IS NOT NULL AND id_patient IS NULL)",
)
@Index('idx_identite_authentification_patient', ['idPatient'])
@Index('idx_identite_authentification_soignant', ['idSoignant'])
export class AuthIdentity {
  @PrimaryColumn({
    name: 'sub',
    type: 'varchar',
    length: 255,
    primaryKeyConstraintName: 'pk_identite_authentification',
  })
  sub!: string;

  @Column({ name: 'type', type: 'varchar', length: 8, nullable: false })
  type!: AuthIdentityType;

  @Column({ name: 'id_patient', type: 'uuid', nullable: true })
  idPatient!: string | null;

  @Column({ name: 'id_soignant', type: 'uuid', nullable: true })
  idSoignant!: string | null;

  @ManyToOne(() => Patient, {
    nullable: true,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_patient',
    foreignKeyConstraintName: 'fk_identite_authentification_patient',
  })
  patient!: Relation<Patient> | null;

  @ManyToOne(() => Caregiver, {
    nullable: true,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'id_soignant',
    foreignKeyConstraintName: 'fk_identite_authentification_soignant',
  })
  soignant!: Relation<Caregiver> | null;
}
