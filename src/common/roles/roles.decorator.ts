import { SetMetadata } from '@nestjs/common';
import { ROLES_KEY } from './roles.constants';
import type { UserRole } from './user-role';

/** Restricts a route to callers whose local profile has one of the given roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
