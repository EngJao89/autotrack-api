import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PUSH_PLATFORMS } from '../device.constants';

export class RegisterDeviceDto {
  @ApiProperty({
    description: 'Expo Push Token',
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
  })
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  pushToken!: string;

  @ApiProperty({
    enum: PUSH_PLATFORMS,
    example: 'ANDROID',
  })
  @IsString()
  @IsIn([...PUSH_PLATFORMS])
  platform!: (typeof PUSH_PLATFORMS)[number];

  @ApiPropertyOptional({
    description:
      'Identificador estável da instalação/dispositivo no cliente (não é o userId)',
    example: 'installation-abc-123',
    maxLength: 128,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  deviceId?: string;
}
