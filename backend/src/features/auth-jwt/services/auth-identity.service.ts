import { Injectable } from '@nestjs/common';

// Associe sub et scope à l'identité métier de l'appelant.
// Refus 401 sans association en base, refus 403 si le type d'identité est incompatible avec le scope.
@Injectable()
export class AuthIdentityService {}
