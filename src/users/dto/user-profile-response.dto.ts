import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { USER_ROLE, type UserRole } from '../../common/roles/user-role';

/**
 * Perfil exposto ao próprio usuário autenticado (GET /v1/users/me, GET /v1/users/:id).
 * Allowlist explícita: sem `firebaseUid` (identificador interno do IdP), sem hashes ou tokens.
 */
export class UserProfileResponseDto {
  @ApiProperty({ example: 'clx123abc' })
  id!: string;

  @ApiProperty({ example: 'user@example.com' })
  email!: string;

  @ApiPropertyOptional({ example: 'Example User', nullable: true })
  name!: string | null;

  @ApiPropertyOptional({
    example: '10000000091',
    nullable: true,
    description: 'CNH completa (somente para o próprio usuário)',
  })
  cnh!: string | null;

  @ApiPropertyOptional({
    example: '52998224725',
    nullable: true,
    description: 'CPF/CNPJ completo (somente para o próprio usuário)',
  })
  document!: string | null;

  @ApiPropertyOptional({ example: 'CPF', nullable: true, enum: ['CPF', 'CNPJ'] })
  documentType!: string | null;

  @ApiPropertyOptional({ example: '+5511999999999', nullable: true })
  phone!: string | null;

  @ApiProperty({
    enum: USER_ROLE,
    example: USER_ROLE.USER,
    description: 'Papel canônico da conta (ATP-55). Use para roteamento no cliente.',
  })
  role!: UserRole;

  @ApiProperty({
    example: false,
    description:
      'Alias de `role === MECHANIC` (ATP-57). Preferir `role` em clientes novos.',
  })
  isMechanic!: boolean;

  @ApiPropertyOptional({
    example: 'https://storage.googleapis.com/…?X-Goog-Expires=3600',
    nullable: true,
    description:
      'URL assinada e temporária da foto de perfil (~1h). Null se não houver foto. Solicite novamente o perfil quando expirar.',
  })
  photoUrl!: string | null;

  @ApiProperty({ example: '2026-10-05T20:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-10-05T20:00:00.000Z' })
  updatedAt!: Date;
}
