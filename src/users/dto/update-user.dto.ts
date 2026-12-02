import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { USER_ROLE, type UserRole } from '../../common/roles/user-role';
import { UserProfileFieldsDto } from './user-profile.fields';

/**
 * Partial update: only provided fields are changed.
 * Explicit null clears a field.
 *
 * `role` / `isMechanic` live only here (not in PUT): PUT replaces the document
 * profile fields and must not reset the role when clients omit it (ATP-57/55).
 * Sending either field updates both (kept in sync). Prefer `role`.
 */
export class UpdateUserDto extends PartialType(UserProfileFieldsDto) {
  @ApiPropertyOptional({
    enum: USER_ROLE,
    example: USER_ROLE.MECHANIC,
    description:
      'Papel da conta (ATP-55). MECHANIC habilita solicitar vínculos; o proprietário ainda aprova cada um. Preferir este campo a `isMechanic`.',
  })
  @IsOptional()
  @IsEnum(USER_ROLE)
  role?: UserRole;

  @ApiPropertyOptional({
    example: true,
    description:
      'Alias legado de `role === MECHANIC` (ATP-57). Se `role` e `isMechanic` forem enviados juntos, `role` prevalece.',
  })
  @IsOptional()
  @IsBoolean()
  isMechanic?: boolean;
}
