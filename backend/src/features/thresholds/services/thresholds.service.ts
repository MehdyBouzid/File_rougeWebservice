import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { isUuid } from '../../../common/validation/validation.utils';
import { createGlobalValidationPipe } from '../../../validation.pipe';
import type { CreateThresholdDto } from '../dto/create-threshold.dto';
import { PatchThresholdDto } from '../dto/patch-threshold.dto';
import {
  ThresholdDto,
  type ThresholdListDto,
} from '../dto/threshold-response.dto';
import { CaregiversService } from '../../caregivers/services/caregivers.service';
import { ThresholdsRepository } from '../repositories/thresholds.repository';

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
      throw new NotFoundException('Seuil introuvable.');
    }

    const threshold = await this.thresholdsRepository.findForPatient(
      seuilId,
      patientId,
    );
    if (!threshold) throw new NotFoundException('Seuil introuvable.');
    return new ThresholdDto(threshold);
  }

  /**
   * Crée un seuil actif après contrôle des bornes ; 409 si un seuil actif du même type existe déjà.
   */
  createPatientThreshold(
    caregiverId: string,
    patientId: string,
    dto: CreateThresholdDto,
  ): Promise<ThresholdDto> {
    return this.runAuthorizedWriteTransaction(
      caregiverId,
      patientId,
      async (manager) => {
        this.assertBounds(dto.valeurMin, dto.valeurMax);

        // Un second seuil actif du même type viole l'index unique : `runAuthorizedWriteTransaction` le traduit en 409.
        const threshold = await this.thresholdsRepository.save(manager, {
          idSeuil: randomUUID(),
          idPatient: patientId,
          typeMesure: dto.typeMesure,
          valeurMin: dto.valeurMin,
          valeurMax: dto.valeurMax,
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
          throw new NotFoundException('Seuil introuvable.');
        }

        // Le verrou de ligne garde cet état valable jusqu'à la fin de la transaction.
        const threshold =
          await this.thresholdsRepository.findForPatientForUpdate(
            manager,
            seuilId,
            patientId,
          );
        if (!threshold) throw new NotFoundException('Seuil introuvable.');

        this.assertIfMatch(ifMatch);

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

        // État final : le PATCH ne remplace que les propriétés envoyées.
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
        this.assertBounds(valeurMin, valeurMax);

        // Activer un second seuil du même type viole l'index unique : `runAuthorizedWriteTransaction` le traduit en 409.
        const thresholdToSave = Object.assign({}, threshold, {
          valeurMin: valeurMin,
          valeurMax: valeurMax,
          actif: actif,
        });
        const updated = await this.thresholdsRepository.save(
          manager,
          thresholdToSave,
        );
        return new ThresholdDto(updated);
      },
    );
  }

  /**
   * Exécute une écriture dans une transaction READ COMMITTED : accès contrôlé, puis consentement verrouillé.
   * Un retrait simultané attend la fin de l'écriture, ou est vu ici et la fait refuser. Les erreurs
   * PostgreSQL attendues sont traduites en erreurs HTTP.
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
            throw new NotFoundException('Patient introuvable.');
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
      throw new NotFoundException('Patient introuvable.');
    }

    const hasAccess = await this.thresholdsRepository.canAccessPatient(
      manager,
      patientId,
      caregiverId,
    );
    if (!hasAccess) throw new NotFoundException('Patient introuvable.');
  }

  /** Refuse (400) un seuil dont le minimum dépasse le maximum. */
  private assertBounds(valeurMin: number, valeurMax: number): void {
    if (valeurMin > valeurMax) {
      throw new BadRequestException(
        'Le minimum doit être inférieur ou égal au maximum.',
      );
    }
  }

  /**
   * Contrôle les préconditions du PATCH : 428 si If-Match manque. La comparaison forte avec l'ETag de
   * l'état verrouillé (412) sera ajoutée ici avec le cache HTTP (TP6) ; d'ici là, aucune écriture n'est possible.
   */
  private assertIfMatch(ifMatch: string | undefined): void {
    if (ifMatch === undefined) {
      throw new HttpException(
        'L’en-tête If-Match est obligatoire.',
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    throw new NotImplementedException(
      'La vérification If-Match n’est pas encore raccordée.',
    );
  }
}
