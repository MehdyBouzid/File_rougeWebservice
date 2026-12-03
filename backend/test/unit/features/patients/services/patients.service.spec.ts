import { NotFoundException } from '@nestjs/common';
import { Patient } from '../../../../../src/features/patients/entities/patient.entity';
import type { PatientsRepository } from '../../../../../src/features/patients/repositories/patients.repository';
import { PatientsService } from '../../../../../src/features/patients/services/patients.service';

const CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

const patient = Object.assign(new Patient(), {
  idPatient: PATIENT_ID,
  nom: 'Martin',
  prenom: null,
  dateNaissance: '1985-04-12',
});
const dto = {
  patientId: PATIENT_ID,
  nom: 'Martin',
  prenom: null,
  dateNaissance: '1985-04-12',
};

describe('PatientsService', () => {
  let listFollowed: jest.Mock;
  let findFollowedById: jest.Mock;
  let service: PatientsService;

  beforeEach(() => {
    listFollowed = jest.fn().mockResolvedValue([[patient], 1]);
    findFollowedById = jest.fn().mockResolvedValue(patient);
    service = new PatientsService({
      listFollowed,
      findFollowedById,
    } as unknown as PatientsRepository);
  });

  describe('listPatients', () => {
    it('propage une panne de persistance au lieu de renvoyer une liste vide', async () => {
      const failure = new Error('connexion perdue');
      listFollowed.mockRejectedValue(failure);

      await expect(service.listPatients(CAREGIVER_ID, {})).rejects.toBe(
        failure,
      );
    });

    it('applique page 0 et size 50 par défaut, pour le soignant fourni', async () => {
      const page = await service.listPatients(CAREGIVER_ID, {});

      expect(listFollowed).toHaveBeenCalledWith(CAREGIVER_ID, 0, 50);
      expect(JSON.parse(JSON.stringify(page))).toEqual({
        items: [dto],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
        links: {
          self: '/patients?page=0&size=50',
          next: null,
          prev: null,
        },
      });
    });

    it('calcule les pages et les liens à partir du total', async () => {
      listFollowed.mockResolvedValue([[patient], 5]);

      const page = await service.listPatients(CAREGIVER_ID, {
        page: 1,
        size: 2,
      });

      expect(page).toMatchObject({
        totalItems: 5,
        totalPages: 3,
        links: {
          self: '/patients?page=1&size=2',
          next: '/patients?page=2&size=2',
          prev: '/patients?page=0&size=2',
        },
      });
    });

    it('renvoie une page vide sans lien voisin quand aucun patient n’est accessible', async () => {
      listFollowed.mockResolvedValue([[], 0]);

      await expect(
        service.listPatients(CAREGIVER_ID, {}),
      ).resolves.toMatchObject({
        items: [],
        totalItems: 0,
        totalPages: 0,
        links: { next: null, prev: null },
      });
    });

    it('pointe vers la dernière page existante au-delà de la fin', async () => {
      listFollowed.mockResolvedValue([[], 3]);

      const page = await service.listPatients(CAREGIVER_ID, {
        page: 9,
        size: 2,
      });

      expect(page.items).toEqual([]);
      expect(page.links).toMatchObject({
        next: null,
        prev: '/patients?page=1&size=2',
      });
    });

    it('n’interroge pas la base pour une identité de soignant inexploitable', async () => {
      await expect(
        service.listPatients('soignant-001', {}),
      ).resolves.toMatchObject({ items: [], totalItems: 0 });
      expect(listFollowed).not.toHaveBeenCalled();
    });
  });

  describe('getPatient', () => {
    it('renvoie le DTO du patient accessible', async () => {
      const result = await service.getPatient(CAREGIVER_ID, PATIENT_ID);

      expect(findFollowedById).toHaveBeenCalledWith(PATIENT_ID, CAREGIVER_ID);
      expect(JSON.parse(JSON.stringify(result))).toEqual(dto);
    });

    it('renvoie 404 pour un patient absent ou hors périmètre', async () => {
      findFollowedById.mockResolvedValue(null);

      await expect(
        service.getPatient(CAREGIVER_ID, PATIENT_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it.each([
      ['patientId mal formé', CAREGIVER_ID, 'patient-001'],
      ['identité de soignant inexploitable', 'soignant-001', PATIENT_ID],
    ])(
      'renvoie le même 404 sans interroger la base : %s',
      async (_label, caregiverId, patientId) => {
        await expect(
          service.getPatient(caregiverId, patientId),
        ).rejects.toThrow('Patient introuvable.');
        expect(findFollowedById).not.toHaveBeenCalled();
      },
    );

    it('propage une erreur de persistance sans la transformer en 404', async () => {
      findFollowedById.mockRejectedValue(new Error('connexion perdue'));

      await expect(
        service.getPatient(CAREGIVER_ID, PATIENT_ID),
      ).rejects.toThrow('connexion perdue');
    });
  });

  it('construit les DTO de liste et de détail sans exposer l’Entity ni ses relations', async () => {
    const entityWithRelations = Object.assign(new Patient(), patient, {
      suivis: [{ idSoignant: CAREGIVER_ID, idPatient: PATIENT_ID }],
    });
    listFollowed.mockResolvedValue([[entityWithRelations], 1]);
    findFollowedById.mockResolvedValue(entityWithRelations);

    const page = await service.listPatients(CAREGIVER_ID, {});
    const detail = await service.getPatient(CAREGIVER_ID, PATIENT_ID);

    for (const result of [page.items[0], detail]) {
      expect(result).not.toBeInstanceOf(Patient);
      expect(Object.keys(result)).toEqual([
        'patientId',
        'nom',
        'prenom',
        'dateNaissance',
      ]);
      expect(result).not.toHaveProperty('suivis');
      expect(JSON.parse(JSON.stringify(result))).toEqual(dto);
    }
    expect(entityWithRelations.suivis).toHaveLength(1);
  });
});
