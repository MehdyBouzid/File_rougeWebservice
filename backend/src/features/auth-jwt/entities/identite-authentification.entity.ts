import { Column, Entity, PrimaryColumn } from 'typeorm';

// Table technique associant le sub du jeton à un patient ou à un soignant (docs/design.md, section 7).
@Entity({ name: 'identite_authentification', schema: 'public' })
export class IdentiteAuthentification {
  @PrimaryColumn({
    name: 'sub',
    type: 'varchar',
    length: 255,
    primaryKeyConstraintName: 'pk_identite_authentification',
  })
  sub!: string;

  @Column({ name: 'type', type: 'varchar', length: 8, nullable: false })
  type!: 'MONTRE' | 'PATIENT' | 'SOIGNANT';

  @Column({ name: 'id_patient', type: 'uuid', nullable: true })
  idPatient!: string | null;

  @Column({ name: 'id_soignant', type: 'uuid', nullable: true })
  idSoignant!: string | null;
}
