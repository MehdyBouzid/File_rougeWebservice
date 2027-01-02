// Identités fictives partagées par l'émetteur de test et l'amorçage de la base. Jamais pour la production.

export const TEST_PATIENT_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_CAREGIVER_ID = '11111111-1111-4111-8111-111111111111';

export const TEST_IDENTITIES = [
  {
    sub: 'dev-montre',
    scope: 'montre',
    type: 'MONTRE',
    patientId: TEST_PATIENT_ID,
    caregiverId: null,
  },
  {
    sub: 'dev-patient',
    scope: 'patient',
    type: 'PATIENT',
    patientId: TEST_PATIENT_ID,
    caregiverId: null,
  },
  {
    sub: 'dev-soignant',
    scope: 'soignant',
    type: 'SOIGNANT',
    patientId: null,
    caregiverId: TEST_CAREGIVER_ID,
  },
];
