import { Reflector } from '@nestjs/core';
import type { AuthScope } from '../constants/auth-scope';

/** Déclare le scope exigé par une route ou par un Controller, contrôlé ensuite par AuthJwtGuard. */
export const RequiredScope = Reflector.createDecorator<AuthScope>();
