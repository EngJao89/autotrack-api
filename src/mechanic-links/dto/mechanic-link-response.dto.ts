import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MechanicLinkParticipantDto {
  @ApiProperty({ example: 'clxuser123' })
  id!: string;

  @ApiPropertyOptional({ example: 'Oficina Exemplo', nullable: true })
  name!: string | null;
}

export class MechanicLinkVehicleDto {
  @ApiProperty({ example: 'clxvehicle123' })
  id!: string;

  @ApiProperty({ example: 'Toyota' })
  brand!: string;

  @ApiProperty({ example: 'Corolla' })
  model!: string;

  @ApiProperty({ example: 2020 })
  year!: number;

  @ApiPropertyOptional({ example: 'ABC1D23', nullable: true })
  licensePlate!: string | null;
}

export class MechanicLinkResponseDto {
  @ApiProperty({ example: 'clxlink123' })
  id!: string;

  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'REVOKED'] })
  status!: 'PENDING' | 'ACTIVE' | 'REVOKED';

  @ApiProperty({
    enum: ['OWNER', 'MECHANIC'],
    description: 'Papel do usuário autenticado neste vínculo',
  })
  myRole!: 'OWNER' | 'MECHANIC';

  @ApiProperty({ type: MechanicLinkParticipantDto })
  owner!: MechanicLinkParticipantDto;

  @ApiProperty({ type: MechanicLinkParticipantDto })
  mechanic!: MechanicLinkParticipantDto;

  @ApiProperty({
    example: 'clxmechanic123',
    description: 'Quem solicitou o vínculo',
  })
  requestedById!: string;

  @ApiProperty({
    type: [MechanicLinkVehicleDto],
    description: 'Veículos com concessão ativa',
  })
  vehicles!: MechanicLinkVehicleDto[];

  @ApiPropertyOptional({ nullable: true })
  respondedAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  endedAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  endedById!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class MechanicInviteResponseDto {
  @ApiProperty({
    example: 'ABCDE-FGHJK',
    description: 'Código em claro, exibido apenas nesta resposta',
  })
  code!: string;

  @ApiProperty({ example: '2026-12-01T23:00:00.000Z' })
  expiresAt!: Date;
}
