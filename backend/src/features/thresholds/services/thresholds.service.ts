import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { isUuid } from '../../../common/validation/validation.utils';
import { createEtag, matchesIfMatch } from '../../../common/cache/etag.util';
import { createGlobalValidationPipe } from '../../../validation.pipe';
import type { CreateThresholdDto } from '../dto/create-threshold.dto';
import { PatchThresholdDto } from '../dto/patch-threshold.dto';
import {
  ThresholdDto,
  type ThresholdListDto,
} from '../dto/threshold-response.dto';
import { CaregiversService } from '../../caregivers/services/caregivers.service';
import type { Threshold } from '../entities/threshold.entity';
import { ThresholdsRepository } from '../repositories/thresholds.repository';

const PATIENT_NOT_FOUND = 'Patient introuvable.';
const THRESHOLD_NOT_FOUND = 'Seuil introuvable.';

// L'ordre contractuel est 404 → 428 → 412 → 400 : le corps du PATCH est validé après les
// préconditions. Le pipe global le validerait avant le Controller, d'où ce pipe déclenché à la main.
const patchBodyPipe = createGlobalValidationPipe();

@Injectable()
export class ThresholdsService {
  constructor(
    private readonly thresholdsRepository: ThresholdsRepository,
    private readonly dataSource: DataSource,
    private readonly caregiversService: CaregiversService,
  ) {}

  /** Liste les seuils du patient ; 404 si le soignant n'y a pas accès. */
  async listPatientThresholds(
    caregiverId: string,
    patientId: string,
  ): Promise<ThresholdListDto> {
    await this.assertPatientAccess(
      this.dataSource.manager,
      caregiverId,
      patientId,
    );
    const thresholds =
      await this.thresholdsRepository.listForPatient(patientId);
    const thresholdDtos: ThresholdDto[] = [];
    for (const threshold of thresholds) {
      thresholdDtos.push(new ThresholdDto(threshold));
    }
    return { items: thresholdDtos };
  }

  /** Retourne un seuil du patient ; 404 si l'accès est refusé ou si le seuil est absent. */
  async getPatientThreshold(
    caregiverId: string,
    patientId: string,
    seuilId: string,
  ): Promise<ThresholdDto> {
    await this.assertPatientAccess(
      this.dataSource.manager,
      caregiverId,
      patientId,
    );
    if (!isUuid(seuilId)) {
      throw new NotFoundException(THRESHOLD_NOT_FOUND);
    }

    const threshold = await this.thresholdsRepository.findForPatient(
      seuilId,
      patientId,
    );
    if (!threshold) {
      throw new NotFoundException(THRESHOLD_NOT_FOUND);
    }
    return new ThresholdDto(threshold);
  }

  /**
   * Crée un seuil actif après contrôle des bornes ; 409 si un seuil actif du même type existe déjà.
   */
  createPatientThreshold(
    caregiverId: string,
    patientId: string,
    thresholdCreation: CreateThresholdDto,
  ): Promise<ThresholdDto> {
    return this.runAuthorizedWriteTransaction(
      caregiverId,
      patientId,
      async (manager) => {
        this.assertBounds(
          thresholdCreation.valeurMin,
          thresholdCreation.valeurMax,
        );

        // Un second seuil actif du même type viole l'index unique, traduit en 409 par la transaction.
        const threshold = await this.thresholdsRepository.save(manager, {
          idSeuil: randomUUID(),
          idPatient: patientId,
          typeMesure: thresholdCreation.typeMesure,
          valeurMin: thresholdCreation.valeurMin,
          valeurMax: thresholdCreation.valeurMax,
          actif: true,
        });
        return new ThresholdDto(threshold);
      },
    );
  }

  /**
   * Modifie un seuil verrouillé, dans l'ordre contractuel des contrôles (404, 428, 412, 400).
   * Seules les propriétés envoyées changent.
   */
  updatePatientThreshold(
    caregiverId: string,
    patientId: string,
    seuilId: string,
    body: unknown,
    ifMatch: string | undefined,
  ): Promise<ThresholdDto> {
    return this.runAuthorizedWriteTransaction(
      caregiverId,
      patientId,
      async (manager) => {
        if (!isUuid(seuilId)) {
          throw new NotFoundException(THRESHOLD_NOT_FOUND);
        }

        // Le verrou de ligne garde cet état valable jusqu'à la fin de la transaction.
        const threshold =
          await this.thresholdsRepository.findForPatientForUpdate(
            manager,
            seuilId,
            patientId,
          );
        if (!threshold) {
          throw new NotFoundException(THRESHOLD_NOT_FOUND);
        }

        this.assertIfMatch(ifMatch, createEtag(new ThresholdDto(threshold)));
        const thresholdPatch = await this.validatePatchBody(body);
        const patchedThreshold = this.applyPatch(threshold, thresholdPatch);
        this.assertBounds(
          patchedThreshold.valeurMin,
          patchedThreshold.valeurMax,
        );

        // Activer un second seuil du même type viole l'index unique, traduit en 409 par la transaction.
        const savedThreshold = await this.thresholdsRepository.save(
          manager,
          patchedThreshold,
        );
        return new ThresholdDto(savedThreshold);
      },
    );
  }

  /** Valide le corps d'un PATCH et refuse (400) une modification sans aucune propriété. */
  private async validatePatchBody(body: unknown): Promise<PatchThresholdDto> {
    const thresholdPatch = (await patchBodyPipe.transform(body, {
      type: 'body',
      metatype: PatchThresholdDto,
    })) as PatchThresholdDto;

    let hasSentProperty = false;
    for (const sentValue of Object.values(thresholdPatch)) {
      if (sentValue !== undefined) {
        hasSentProperty = true;
      }
    }
    if (!hasSentProperty) {
      throw new BadRequestException(
        'La modification doit contenir au moins une propriété.',
      );
    }
    return thresholdPatch;
  }

  /** Construit l'état final du seuil, où seules les propriétés envoyées remplacent les anciennes. */
  private applyPatch(
    threshold: Threshold,
    thresholdPatch: PatchThresholdDto,
  ): Omit<Threshold, 'patient'> {
    let valeurMin = threshold.valeurMin;
    if (thresholdPatch.valeurMin !== undefined) {
      valeurMin = thresholdPatch.valeurMin;
    }
    let valeurMax = threshold.valeurMax;
    if (thresholdPatch.valeurMax !== undefined) {
      valeurMax = thresholdPatch.valeurMax;
    }
    let actif = threshold.actif;
    if (thresholdPatch.actif !== undefined) {
      actif = thresholdPatch.actif;
    }

    return {
      idSeuil: threshold.idSeuil,
      idPatient: threshold.idPatient,
      typeMesure: threshold.typeMesure,
      valeurMin: valeurMin,
      valeurMax: valeurMax,
      actif: actif,
    };
  }

  /**
   * Exécute une écriture dans une transaction READ COMMITTED : accès contrôlé, puis consentement
   * verrouillé. Un retrait simultané attend la fin de l'écriture, ou est vu ici et la fait refuser.
   * Les erreurs PostgreSQL attendues sont traduites en erreurs HTTP.
   */
  private async runAuthorizedWriteTransaction<T>(
    caregiverId: string,
    patientId: string,
    operation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.dataSource.transaction(
        'READ COMMITTED',
        async (manager) => {
          await this.assertPatientAccess(manager, caregiverId, patientId);
          const consentIsActive =
            await this.caregiversService.lockActiveConsent(
              manager,
              caregiverId,
              patientId,
            );
          if (!consentIsActive) {
            throw new NotFoundException(PATIENT_NOT_FOUND);
          }
          return operation(manager);
        },
      );
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError = error.driverError as {
          code?: string;
          constraint?: string;
        };
        const code = driverError.code;
        const constraint = driverError.constraint;
        // L'index tranche aussi les créations ou activations concurrentes.
        if (code === '23505' && constraint === 'uq_seuil_actif_patient_type') {
          throw new ConflictException('Un seuil actif de ce type existe déjà.');
        }
        // NUMERIC(6, 2) : au-delà de 9999,99 en valeur absolue, PostgreSQL refuse la valeur.
        if (code === '22003') {
          throw new BadRequestException(
            'Les bornes dépassent la capacité de stockage du seuil.',
          );
        }
      }
      throw error;
    }
  }

  /**
   * Lève un 404 si le soignant n'a ni suivi ni consentement actif, comme pour un patient inexistant
   * (protection BOLA).
   */
  private async assertPatientAccess(
    manager: EntityManager,
    caregiverId: string,
    patientId: string,
  ): Promise<void> {
    if (!isUuid(caregiverId) || !isUuid(patientId)) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }

    const hasAccess = await this.thresholdsRepository.canAccessPatient(
      manager,
      patientId,
      caregiverId,
    );
    if (!hasAccess) {
      throw new NotFoundException(PATIENT_NOT_FOUND);
    }
  }

  /** Refuse (400) un seuil dont le minimum dépasse le maximum. */
  private assertBounds(valeurMin: number, valeurMax: number): void {
    if (valeurMin > valeurMax) {
      throw new BadRequestException(
        'Le minimum doit être inférieur ou égal au maximum.',
      );
    }
  }

  /** Protège contre l'écrasement d'une modification : 428 sans If-Match, 412 si le seuil a changé. */
  private assertIfMatch(
    ifMatch: string | undefined,
    currentEtag: string,
  ): void {
    if (ifMatch === undefined) {
      throw new HttpException(
        'L’en-tête If-Match est obligatoire.',
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    if (!matchesIfMatch(ifMatch, currentEtag)) {
      throw new HttpException(
        'Le seuil a été modifié depuis sa lecture.',
        HttpStatus.PRECONDITION_FAILED,
      );
    }
  }
}
