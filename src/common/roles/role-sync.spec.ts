import { resolveUserRole, rolePersistence } from './role-sync';
import { USER_ROLE } from './user-role';

describe('role-sync', () => {
  it('resolves role preferring explicit role over isMechanic', () => {
    expect(
      resolveUserRole({ role: USER_ROLE.USER, isMechanic: true }),
    ).toBe(USER_ROLE.USER);
    expect(resolveUserRole({ isMechanic: true })).toBe(USER_ROLE.MECHANIC);
    expect(resolveUserRole({})).toBe(USER_ROLE.USER);
  });

  it('persists both columns in sync', () => {
    expect(rolePersistence(USER_ROLE.MECHANIC)).toEqual({
      role: USER_ROLE.MECHANIC,
      isMechanic: true,
    });
    expect(rolePersistence(USER_ROLE.USER)).toEqual({
      role: USER_ROLE.USER,
      isMechanic: false,
    });
  });
});
