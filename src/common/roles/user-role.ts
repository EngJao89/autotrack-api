/**
 * Application roles (ATP-55). Mirrors Prisma `UserRole`.
 * Ownership of vehicles is independent: a MECHANIC may still own vehicles.
 */
export const USER_ROLE = {
  USER: 'USER',
  MECHANIC: 'MECHANIC',
} as const;

export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];

export const USER_ROLES = Object.values(USER_ROLE);

export function isUserRole(value: unknown): value is UserRole {
  return value === USER_ROLE.USER || value === USER_ROLE.MECHANIC;
}
