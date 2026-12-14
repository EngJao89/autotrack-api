import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PUSH_PLATFORMS } from '../device.constants';

export class DeviceResponseDto {
  @ApiProperty({ example: 'clxdevice01' })
  id!: string;

  @ApiProperty({
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
  })
  pushToken!: string;

  @ApiProperty({ enum: PUSH_PLATFORMS, example: 'ANDROID' })
  platform!: (typeof PUSH_PLATFORMS)[number];

  @ApiPropertyOptional({
    example: 'installation-abc-123',
    nullable: true,
  })
  deviceId!: string | null;

  @ApiProperty({ example: true })
  active!: boolean;

  @ApiProperty({ example: '2026-12-13T21:00:00.000Z' })
  lastUsedAt!: string;

  @ApiProperty({ example: '2026-12-13T21:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-12-13T21:00:00.000Z' })
  updatedAt!: string;
}

export class DeviceListResponseDto {
  @ApiProperty({ type: [DeviceResponseDto] })
  items!: DeviceResponseDto[];
}

export class UnregisterDeviceResponseDto {
  @ApiProperty({
    description: 'Quantidade de dispositivos desativados',
    example: 1,
  })
  deactivated!: number;
}
