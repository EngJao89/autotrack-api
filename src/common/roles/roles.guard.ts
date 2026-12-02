import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { REQUEST_USER_ROLE_KEY } from '../user-context/user-context.constants';
import { ROLE_ERROR_CODE, ROLES_KEY } from './roles.constants';
import type { UserRole } from './user-role';

type RoleRequest = Request & {
  [REQUEST_USER_ROLE_KEY]?: UserRole;
};

/**
 * Enforces `@Roles(...)` after `UserContextGuard` has attached the local role.
 * Routes without `@Roles` are unrestricted by this guard.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RoleRequest>();
    const role = request[REQUEST_USER_ROLE_KEY];

    if (!role || !required.includes(role)) {
      throw new ForbiddenException({
        code: ROLE_ERROR_CODE.ROLE_REQUIRED,
        message: `Requires one of roles: ${required.join(', ')}`,
      });
    }

    return true;
  }
}
