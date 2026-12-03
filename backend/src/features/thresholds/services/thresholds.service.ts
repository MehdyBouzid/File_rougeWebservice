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
    return {
      items: thresholds.map((threshold) => new ThresholdDto(threshold)),
    };
  }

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
    const threshold = isUuid(seuilId)
      ? await this.thresholdsRepository.findForPatient(seuilId, patientId)
      : null;
    if (!threshold) throw new NotFoundException('Seuil introuvable.');
    return new ThresholdDto(threshold);
  }

  createPatientThreshold(
    caregiverId: string,
    patientId: string,
    dto: CreateThresholdDto,
  ): Promise<ThresholdDto> {
    return this.write(caregiverId, patientId, async (manager) => {
      this.assertBounds(dto.valeurMin, dto.valeurMax);

      // Un second seuil actif du même type viole l'index unique : `write` le traduit en 409.
      const threshold = await this.thresholdsRepository.save(manager, {
        idSeuil: randomUUID(),
        idPatient: patientId,
        ...dto,
        actif: true,
      });
      return new ThresholdDto(threshold);
    });
  }

  updatePatientThreshold(
    caregiverId: string,
    patientId: string,
    seuilId: string,
    body: unknown,
    ifMatch: string | undefined,
  ): Promise<ThresholdDto> {
    return this.write(caregiverId, patientId, async (manager) => {
      // Le verrou de ligne garde cet état valable jusqu'à la fin de la transaction.
      const threshold = isUuid(seuilId)
        ? await this.thresholdsRepository.findForPatientForUpdate(
            manager,
            seuilId,
            patientId,
          )
        : null;
      if (!threshold) throw new NotFoundException('Seuil introuvable.');

      this.assertIfMatch(ifMatch, createEtag(new ThresholdDto(threshold)));

      const patch = (await patchBodyPipe.transform(body, {
        type: 'body',
        metatype: PatchThresholdDto,
      })) as PatchThresholdDto;
      if (Object.values(patch).every((value) => value === undefined)) {
        throw new BadRequestException(
          'La modification doit contenir au moins une propriété.',
        );
      }

      // État final : le PATCH ne remplace que les propriétés envoyées.
      const {
        valeurMin = threshold.valeurMin,
        valeurMax = threshold.valeurMax,
        actif = threshold.actif,
      } = patch;
      this.assertBounds(valeurMin, valeurMax);

      // Activer un second seuil du même type viole l'index unique : `write` le traduit en 409.
      const updated = await this.thresholdsRepository.save(manager, {
        ...threshold,
        valeurMin,
        valeurMax,
        actif,
      });
      return new ThresholdDto(updated);
    });
  }

  // Toute écriture : transaction READ COMMITTED, accès contrôlé, puis consentement verrouillé :
  // un retrait simultané attend la fin de l'écriture, ou est vu ici et la fait refuser.
  // Les erreurs PostgreSQL attendues sont traduites en erreurs HTTP.
  private async write<T>(
    caregiverId: string,
    patientId: string,
    work: (manager: EntityManager) => Promise<T>,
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
          return work(manager);
        },
      );
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { code, constraint } = error.driverError as {
          code?: string;
          constraint?: string;
        };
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

  // Sans suivi ni consentement actif, même 404 que pour un patient inexistant (BOLA).
  private async assertPatientAccess(
    manager: EntityManager,
    caregiverId: string,
    patientId: string,
  ): Promise<void> {
    const hasAccess =
      isUuid(caregiverId) &&
      isUuid(patientId) &&
      (await this.thresholdsRepository.canAccessPatient(
        manager,
        patientId,
        caregiverId,
      ));
    if (!hasAccess) throw new NotFoundException('Patient introuvable.');
  }

  private assertBounds(valeurMin: number, valeurMax: number): void {
    if (valeurMin > valeurMax) {
      throw new BadRequestException(
        'Le minimum doit être inférieur ou égal au maximum.',
      );
    }
  }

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
