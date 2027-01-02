import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AlertsController } from '../../../../src/features/alerts/controllers/alerts.controller';
import { RequiredScope } from '../../../../src/features/auth-jwt/decorators/required-scope.decorator';
import { AuthJwtGuard } from '../../../../src/features/auth-jwt/guards/auth-jwt.guard';
import { ConsentsController } from '../../../../src/features/consents/controllers/consents.controller';
import { MeasurementsController } from '../../../../src/features/measurements/controllers/measurements.controller';
import { PatientsController } from '../../../../src/features/patients/controllers/patients.controller';
import { ThresholdsController } from '../../../../src/features/thresholds/controllers/thresholds.controller';

/** Lit une métadonnée posée sur une route, sinon sur son Controller, comme le fait Nest. */
function readRouteMetadata(
  key: string,
  controller: { prototype: object },
  methodName: string,
): unknown {
  const handler = Object.getOwnPropertyDescriptor(
    controller.prototype,
    methodName,
  );
  if (handler === undefined) {
    throw new Error(`Route absente : ${methodName}`);
  }
  const methodMetadata: unknown = Reflect.getMetadata(
    key,
    handler.value as object,
  );
  if (methodMetadata !== undefined) {
    return methodMetadata;
  }
  return Reflect.getMetadata(key, controller) as unknown;
}

describe('Raccordement des routes au Guard JWT', () => {
  // Scopes exigés par openapi.yaml, route par route.
  it.each([
    [PatientsController, 'listPatients', 'soignant'],
    [PatientsController, 'getPatient', 'soignant'],
    [ThresholdsController, 'listPatientThresholds', 'soignant'],
    [ThresholdsController, 'getPatientThreshold', 'soignant'],
    [ThresholdsController, 'createPatientThreshold', 'soignant'],
    [ThresholdsController, 'updatePatientThreshold', 'soignant'],
    [AlertsController, 'listAlerts', 'soignant'],
    [AlertsController, 'getAlert', 'soignant'],
    [AlertsController, 'acknowledgeAlert', 'soignant'],
    [ConsentsController, 'listMyConsents', 'patient'],
    [ConsentsController, 'withdrawConsent', 'patient'],
    [MeasurementsController, 'listPatientMeasurements', 'soignant'],
    [MeasurementsController, 'ingestMeasurements', 'montre'],
  ])('%p.%s exige le scope %s', (controller, methodName, scope) => {
    const expectedGuards = [AuthJwtGuard];
    expect(
      readRouteMetadata(GUARDS_METADATA, controller, methodName),
    ).toStrictEqual(expectedGuards);
    expect(readRouteMetadata(RequiredScope.KEY, controller, methodName)).toBe(
      scope,
    );
  });
});
