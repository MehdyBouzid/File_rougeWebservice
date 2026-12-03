import { Caregiver } from '../../../../../src/features/caregivers/entities/caregiver.entity';
import { ConsentDto } from '../../../../../src/features/consents/dto/consent-response.dto';
import { Consent } from '../../../../../src/features/consents/entities/consent.entity';

describe('ConsentDto — consentement et identité minimale du soignant', () => {
  const caregiver = (nom: string | null, prenom: string | null) =>
    Object.assign(new Caregiver(), {
      idSoignant: 'soignant-test',
      nom,
      prenom,
      specialite: 'Cardiologie',
      email: 'soignant@example.test',
    });

  it('projette uniquement les propriétés validées, sans Entity ni profil complet', () => {
    const consent = Object.assign(new Consent(), {
      idConsentement: 'consent-test',
      idPatient: 'patient-test',
      idSoignant: 'soignant-test',
      dateDebut: new Date('2026-11-01T10:00:00Z'),
      dateFin: null,
      soignant: caregiver('Durand', 'Alex'),
    });

    const dto = new ConsentDto(consent, 'ACTIF');

    expect(JSON.parse(JSON.stringify(dto))).toEqual({
      consentId: 'consent-test',
      soignant: { soignantId: 'soignant-test', nom: 'Durand', prenom: 'Alex' },
      dateDebut: '2026-11-01T10:00:00.000Z',
      dateFin: null,
      etat: 'ACTIF',
    });
  });

  it('conserve les clés du soignant lorsque son nom et son prénom sont nuls', () => {
    const dto = new ConsentDto(
      {
        idConsentement: 'consent-test',
        dateDebut: null,
        dateFin: null,
        soignant: caregiver(null, null),
      },
      'INACTIF',
    );

    expect(dto.dateDebut).toBeNull();
    expect(dto.dateFin).toBeNull();
    expect(dto.etat).toBe('INACTIF');
    expect(JSON.parse(JSON.stringify(dto.soignant))).toEqual({
      soignantId: 'soignant-test',
      nom: null,
      prenom: null,
    });
  });

  it('sérialise les deux dates en UTC', () => {
    const dto = new ConsentDto(
      {
        idConsentement: 'consent-test',
        soignant: caregiver('Durand', 'Alex'),
        dateDebut: new Date('2026-11-01T12:00:00+02:00'),
        dateFin: new Date('2026-12-01T12:00:00+02:00'),
      },
      'INACTIF',
    );

    expect(dto.dateDebut).toBe('2026-11-01T10:00:00.000Z');
    expect(dto.dateFin).toBe('2026-12-01T10:00:00.000Z');
  });
});
