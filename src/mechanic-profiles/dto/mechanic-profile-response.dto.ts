import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Full self-view (includes document). */
export class MechanicProfileResponseDto {
  @ApiProperty({ example: 'clxprofile123' })
  id!: string;

  @ApiProperty({ example: 'clxuser123' })
  userId!: string;

  @ApiProperty({ example: 'Oficina Centro' })
  displayName!: string;

  @ApiPropertyOptional({ example: '11222333000181', nullable: true })
  document!: string | null;

  @ApiPropertyOptional({
    example: 'CNPJ',
    enum: ['CPF', 'CNPJ'],
    nullable: true,
  })
  documentType!: string | null;

  @ApiPropertyOptional({ example: '+5511999999999', nullable: true })
  phone!: string | null;

  @ApiPropertyOptional({ example: 'São Paulo', nullable: true })
  city!: string | null;

  @ApiPropertyOptional({
    example: 'Rua das Oficinas, 100',
    nullable: true,
  })
  serviceAddress!: string | null;

  @ApiProperty({ type: [String], example: ['motor', 'freios'] })
  specialties!: string[];

  @ApiPropertyOptional({
    example: 'Atendimento em geral e diagnóstico eletrônico.',
    nullable: true,
  })
  description!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

/**
 * Public view for an owner with an ACTIVE mechanic link (LGPD).
 * Omits document / documentType.
 */
export class MechanicProfilePublicResponseDto {
  @ApiProperty({ example: 'clxprofile123' })
  id!: string;

  @ApiProperty({ example: 'clxuser123' })
  userId!: string;

  @ApiProperty({ example: 'Oficina Centro' })
  displayName!: string;

  @ApiPropertyOptional({ example: '+5511999999999', nullable: true })
  phone!: string | null;

  @ApiPropertyOptional({ example: 'São Paulo', nullable: true })
  city!: string | null;

  @ApiPropertyOptional({
    example: 'Rua das Oficinas, 100',
    nullable: true,
  })
  serviceAddress!: string | null;

  @ApiProperty({ type: [String], example: ['motor', 'freios'] })
  specialties!: string[];

  @ApiPropertyOptional({
    example: 'Atendimento em geral e diagnóstico eletrônico.',
    nullable: true,
  })
  description!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
