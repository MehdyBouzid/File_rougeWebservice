import type { PaginationLinks } from '../../../common/http/pagination.util';
import type { MeasurementType } from '../../../common/types/measurement-type.enum';
import type { Alert, AlertStatus } from '../entities/alert.entity';

// Résumé d'une alerte dans la liste : identité du patient limitée au nom et au prénom.
export class AlertSummaryDto {
  readonly alertId: string;
  readonly patientId: string;
  readonly nomPatient: string;
  readonly prenomPatient: string;
  readonly typeMesure: MeasurementType;
  readonly horodatage: string;
  readonly statut: AlertStatus;

  constructor(alert: Alert) {
    this.alertId = alert.idAlerte;
    this.patientId = alert.mesure.idPatient;

    // Le contrat attend des chaînes : un nom ou un prénom absent devient ''.
    this.nomPatient = '';
    if (alert.mesure.patient.nom !== null) {
      this.nomPatient = alert.mesure.patient.nom;
    }
    this.prenomPatient = '';
    if (alert.mesure.patient.prenom !== null) {
      this.prenomPatient = alert.mesure.patient.prenom;
    }

    this.typeMesure = alert.seuil.typeMesure;
    this.horodatage = alert.horodatage.toISOString();
    this.statut = alert.statut;
  }
}

export interface AlertPageDto {
  items: AlertSummaryDto[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  links: PaginationLinks;
}

// Détail d'une alerte : `valeurMesuree` est la valeur du champ surveillé par le seuil.
export class AlertDetailDto {
  readonly alertId: string;
  readonly patientId: string;
  readonly typeMesure: MeasurementType;
  readonly valeurMesuree: number;
  readonly valeurSeuil: number;
  readonly statut: AlertStatus;
  readonly horodatage: string;

  constructor(alert: Alert, measuredValue: number) {
    this.alertId = alert.idAlerte;
    this.patientId = alert.mesure.idPatient;
    this.typeMesure = alert.seuil.typeMesure;
    this.valeurMesuree = measuredValue;
    this.valeurSeuil = alert.valeurSeuil;
    this.statut = alert.statut;
    this.horodatage = alert.horodatage.toISOString();
  }
}
