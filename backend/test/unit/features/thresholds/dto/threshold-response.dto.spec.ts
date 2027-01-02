import { MeasurementType } from '../../../../../src/common/types/measurement-type.enum';
import { ThresholdDto } from '../../../../../src/features/thresholds/dto/threshold-response.dto';
import { Threshold } from '../../../../../src/features/thresholds/entities/threshold.entity';

describe('ThresholdDto', () => {
  const threshold = Object.assign(new Threshold(), {
    idSeuil: '33333333-3333-4333-8333-333333333333',
    idPatient: '22222222-2222-4222-8222-222222222222',
    typeMesure: MeasurementType.FREQUENCE_CARDIAQUE,
    valeurMin: 60,
    valeurMax: 100,
    actif: true,
    patient: { nom: 'Information non exposable' },
  });

  it('projette les six champs du contrat sans exposer l’Entity ni le patient', () => {
    const dto = new ThresholdDto(threshold);

    expect(dto).not.toBeInstanceOf(Threshold);
    expect(JSON.parse(JSON.stringify(dto))).toEqual({
      seuilId: threshold.idSeuil,
      patientId: threshold.idPatient,
      typeMesure: 'FREQUENCE_CARDIAQUE',
      valeurMin: 60,
      valeurMax: 100,
      actif: true,
    });
    expect(threshold.patient).toHaveProperty('nom');
  });

  it('conserve les décimales stockées, les bornes égales et la désactivation', () => {
    const storedThreshold = Object.assign({}, threshold, {
      valeurMin: 12.34,
      valeurMax: 12.34,
      actif: false,
    });
    const dto = new ThresholdDto(storedThreshold);

    expect(dto).toMatchObject({
      valeurMin: 12.34,
      valeurMax: 12.34,
      actif: false,
    });
  });
});
