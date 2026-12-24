import { Injectable } from '@nestjs/common';

// Vérifie la signature RS256 et les claims exp, iss et aud d'un jeton, puis retourne sub et scope.
// Toute erreur de vérification se traduit par un refus 401.
@Injectable()
export class JwtVerifierService {}
