import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUEST_USER_ROLE_KEY } from '../user-context/user-context.constants';
import { ROLE_ERROR_CODE, ROLES_KEY } from './roles.constants';
import { RolesGuard } from './roles.guard';
import { USER_ROLE } from './user-role';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  const createContext = (role?: string): ExecutionContext => {
    const request = {
      [REQUEST_USER_ROLE_KEY]: role,
    };
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as ExecutionContext;
  };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('allows when no roles are required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(createContext())).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      expect.anything(),
      expect.anything(),
    ]);
  });

  it('allows when the caller has a required role', () => {
    reflector.getAllAndOverride.mockReturnValue([USER_ROLE.MECHANIC]);
    expect(guard.canActivate(createContext(USER_ROLE.MECHANIC))).toBe(true);
  });

  it('rejects when the caller lacks a required role', () => {
    reflector.getAllAndOverride.mockReturnValue([USER_ROLE.MECHANIC]);

    try {
      guard.canActivate(createContext(USER_ROLE.USER));
      fail('expected ForbiddenException');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toEqual({
        code: ROLE_ERROR_CODE.ROLE_REQUIRED,
        message: 'Requires one of roles: MECHANIC',
      });
    }
  });

  it('rejects when role was not attached to the request', () => {
    reflector.getAllAndOverride.mockReturnValue([USER_ROLE.USER]);

    expect(() => guard.canActivate(createContext())).toThrow(
      ForbiddenException,
    );
  });
});
