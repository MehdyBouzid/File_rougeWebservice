import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthIdentity } from '../entities/auth-identity.entity';

@Injectable()
export class AuthIdentitiesRepository {
  constructor(
    @InjectRepository(AuthIdentity)
    private readonly authIdentities: Repository<AuthIdentity>,
  ) {}

  /** Lit en base l'association d'un sub, sans cache ; null signifie qu'aucune n'existe. */
  findBySub(sub: string): Promise<AuthIdentity | null> {
    return this.authIdentities.findOneBy({ sub: sub });
  }
}
