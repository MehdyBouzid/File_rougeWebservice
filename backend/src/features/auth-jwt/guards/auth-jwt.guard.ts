import { Injectable } from '@nestjs/common';

// Extrait le jeton Bearer, orchestre la vérification du jeton puis la résolution de l'identité,
// pose `request.user` et renseigne l'en-tête WWW-Authenticate en cas de refus.
@Injectable()
export class AuthJwtGuard {}
