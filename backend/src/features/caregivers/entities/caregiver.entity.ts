import { Column, Entity, OneToMany, PrimaryColumn, Unique } from 'typeorm';
import type { Relation } from 'typeorm';
import type { Consent } from '../../consents/entities/consent.entity';
import type { PatientFollow } from '../../patients/entities/patient-follow.entity';

@Entity({ name: 'soignant', schema: 'public' })
@Unique('uq_soignant_email', ['email'])
export class Caregiver {
  @PrimaryColumn({
    name: 'id_soignant',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_soignant',
  })
  idSoignant!: string;

  @Column({ name: 'nom', type: 'varchar', length: 100, nullable: true })
  nom!: string | null;

  @Column({ name: 'prenom', type: 'varchar', length: 100, nullable: true })
  prenom!: string | null;

  @Column({ name: 'specialite', type: 'varchar', length: 100, nullable: true })
  specialite!: string | null;

  @Column({
    name: 'email',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  email!: string | null;

  @OneToMany('PatientFollow', 'soignant')
  suivis!: Relation<PatientFollow[]>;

  @OneToMany('Consent', 'soignant')
  consents!: Relation<Consent[]>;
}
