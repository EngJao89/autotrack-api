import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { UserProfileFieldsDto } from './user-profile.fields';

/**
 * Partial update: only provided fields are changed.
 * Explicit null clears a field.
 *
 * `isMechanic` lives only here (not in PUT): PUT replaces the document profile
 * fields and must not reset the mechanic flag when clients omit it (ATP-57).
 */
export class UpdateUserDto extends PartialType(UserProfileFieldsDto) {
  @ApiPropertyOptional({
    example: true,
    description:
      'Marca a conta como mecânico. Não concede acesso sozinha: o proprietário ainda precisa aprovar cada vínculo.',
  })
  @IsOptional()
  @IsBoolean()
  isMechanic?: boolean;
}
