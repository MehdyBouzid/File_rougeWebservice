import { Column, Entity, OneToMany, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import type { Consent } from '../../consents/entities/consent.entity';
import type { PatientFollow } from './patient-follow.entity';

@Entity({ name: 'patient', schema: 'public' })
export class Patient {
  @PrimaryColumn({
    name: 'id_patient',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_patient',
  })
  idPatient!: string;

  @Column({ name: 'nom', type: 'varchar', length: 100, nullable: true })
  nom!: string | null;

  @Column({ name: 'prenom', type: 'varchar', length: 100, nullable: true })
  prenom!: string | null;

  @Column({ name: 'date_naissance', type: 'date', nullable: true })
  dateNaissance!: string | null;

  @OneToMany('PatientFollow', 'patient')
  suivis!: Relation<PatientFollow[]>;

  @OneToMany('Consent', 'patient')
  consents!: Relation<Consent[]>;
}
