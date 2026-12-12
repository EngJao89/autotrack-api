import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsString,
  ValidateNested,
} from 'class-validator';
import { NOTIFICATION_EVENT_TYPES } from '../notification.constants';

export class NotificationPreferenceItemDto {
  @ApiProperty({
    enum: NOTIFICATION_EVENT_TYPES,
    example: 'MECHANIC_LINK_REQUESTED',
  })
  @IsString()
  @IsIn([...NOTIFICATION_EVENT_TYPES])
  eventType!: (typeof NOTIFICATION_EVENT_TYPES)[number];

  @ApiProperty({ example: true })
  @IsBoolean()
  inAppEnabled!: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  pushEnabled!: boolean;
}

export class NotificationPreferenceResponseDto extends NotificationPreferenceItemDto {
  @ApiProperty({
    description:
      'True quando o valor é o default do catálogo (sem override persistido)',
    example: true,
  })
  isDefault!: boolean;
}

export class NotificationPreferencesListResponseDto {
  @ApiProperty({ type: [NotificationPreferenceResponseDto] })
  items!: NotificationPreferenceResponseDto[];
}

export class UpdateNotificationPreferencesDto {
  @ApiProperty({
    type: [NotificationPreferenceItemDto],
    description: 'Overrides a persistir (upsert por eventType)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  items!: NotificationPreferenceItemDto[];
}
