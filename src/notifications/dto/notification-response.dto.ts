import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_RESOURCE_TYPES,
} from '../notification.constants';

export class NotificationResourceDto {
  @ApiProperty({
    enum: NOTIFICATION_RESOURCE_TYPES,
    example: 'mechanic_link',
  })
  type!: (typeof NOTIFICATION_RESOURCE_TYPES)[number];

  @ApiProperty({ example: 'clxlink123' })
  id!: string;
}

export class NotificationResponseDto {
  @ApiProperty({ example: 'clxnotif123' })
  id!: string;

  @ApiProperty({
    enum: NOTIFICATION_EVENT_TYPES,
    example: 'MECHANIC_LINK_REQUESTED',
  })
  type!: (typeof NOTIFICATION_EVENT_TYPES)[number];

  @ApiProperty({ example: 'Novo pedido de vínculo' })
  title!: string;

  @ApiProperty({
    example: 'Um mecânico solicitou acesso aos seus veículos.',
  })
  body!: string;

  @ApiPropertyOptional({
    type: NotificationResourceDto,
    nullable: true,
  })
  resource!: NotificationResourceDto | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Null enquanto não lida',
  })
  readAt!: Date | null;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: [NotificationResponseDto] })
  items!: NotificationResponseDto[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'Cursor para a próxima página; null se não houver mais itens',
    example: 'MjAyNi0xMi0xMVQyMDowMDowMC4wMDBafGNseG5vdGlmMTIz',
  })
  nextCursor!: string | null;
}

export class UnreadCountResponseDto {
  @ApiProperty({ example: 3 })
  unreadCount!: number;
}

export class MarkAllReadResponseDto {
  @ApiProperty({ example: 5 })
  markedCount!: number;
}
