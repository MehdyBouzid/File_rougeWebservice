import { PatientDto } from '../../../../../src/features/patients/dto/patient-response.dto';
import { Patient } from '../../../../../src/features/patients/entities/patient.entity';
import { PatientFollow } from '../../../../../src/features/patients/entities/patient-follow.entity';

describe('PatientDto — représentation commune', () => {
  it('projette uniquement les quatre champs validés, sans Entity ni relations', () => {
    const patient = Object.assign(new Patient(), {
      idPatient: '22222222-2222-4222-8222-222222222222',
      nom: 'Martin',
      prenom: 'Camille',
      dateNaissance: '1985-04-12',
      suivis: [new PatientFollow()],
    });

    const dto = new PatientDto(patient);

    expect(dto).not.toBe(patient);
    expect(dto).not.toBeInstanceOf(Patient);
    expect(JSON.parse(JSON.stringify(dto))).toEqual({
      patientId: patient.idPatient,
      nom: 'Martin',
      prenom: 'Camille',
      dateNaissance: '1985-04-12',
    });
    expect(patient.suivis).toHaveLength(1);
  });

  it('conserve les quatre clés et les valeurs nulles du mapping de persistance', () => {
    const dto = new PatientDto({
      idPatient: '22222222-2222-4222-8222-222222222222',
      nom: null,
      prenom: null,
      dateNaissance: null,
    });

    expect(Object.keys(dto)).toEqual([
      'patientId',
      'nom',
      'prenom',
      'dateNaissance',
    ]);
    expect(dto).toMatchObject({ nom: null, prenom: null, dateNaissance: null });
  });
});
