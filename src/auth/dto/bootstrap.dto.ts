import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { USER_ROLE, type UserRole } from '../../common/roles/user-role';

/**
 * Optional body for POST /v1/auth/bootstrap (ATP-55).
 * `role` is applied only when the local profile is created in this call.
 * Re-bootstrap of an existing account ignores `role` (no silent promotion).
 */
export class BootstrapDto {
  @ApiPropertyOptional({
    enum: USER_ROLE,
    example: USER_ROLE.USER,
    description:
      'Papel inicial na criação da conta. Contas existentes ignoram este campo; ' +
      'para mudar depois use PATCH /v1/users/:id. Default: USER.',
  })
  @IsOptional()
  @IsEnum(USER_ROLE)
  role?: UserRole;
}
