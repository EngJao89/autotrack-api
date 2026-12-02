import { USER_ROLE, type UserRole } from './user-role';

/** Canonical role from either field; prefers explicit `role` when present. */
export function resolveUserRole(input: {
  role?: UserRole | null;
  isMechanic?: boolean | null;
}): UserRole {
  if (input.role === USER_ROLE.USER || input.role === USER_ROLE.MECHANIC) {
    return input.role;
  }
  return input.isMechanic ? USER_ROLE.MECHANIC : USER_ROLE.USER;
}

/** Persist both columns so legacy `isMechanic` clients stay consistent. */
export function rolePersistence(role: UserRole): {
  role: UserRole;
  isMechanic: boolean;
} {
  return {
    role,
    isMechanic: role === USER_ROLE.MECHANIC,
  };
}
