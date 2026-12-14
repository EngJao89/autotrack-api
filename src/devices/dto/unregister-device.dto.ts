import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

/**
 * Logout / remoção: informe `pushToken` e/ou `deviceId` (pelo menos um).
 * O userId nunca vem do cliente — usa o ator autenticado.
 */
export class UnregisterDeviceDto {
  @ApiPropertyOptional({
    description: 'Expo Push Token a desativar',
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
  })
  @ValidateIf((o: UnregisterDeviceDto) => !o.deviceId)
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  pushToken?: string;

  @ApiPropertyOptional({
    description: 'Identificador da instalação no cliente',
    example: 'installation-abc-123',
  })
  @ValidateIf((o: UnregisterDeviceDto) => !o.pushToken)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  deviceId?: string;
}
