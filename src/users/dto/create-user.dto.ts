import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { USER_ROLE, type UserRole } from '../../common/roles/user-role';

export class CreateUserDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'E-mail único do usuário (normalizado para lowercase)',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiPropertyOptional({
    example: 'Example User',
    description: 'Nome de exibição (opcional). Não envie senha ou outros secrets.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    enum: USER_ROLE,
    example: USER_ROLE.USER,
    description:
      'Papel inicial (ATP-55). Default USER. Em produção preferir POST /v1/auth/bootstrap.',
  })
  @IsOptional()
  @IsEnum(USER_ROLE)
  role?: UserRole;
}
