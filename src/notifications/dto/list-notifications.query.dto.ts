import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  NOTIFICATION_LIST_DEFAULT_LIMIT,
  NOTIFICATION_LIST_MAX_LIMIT,
} from '../notification.constants';

function toOptionalBoolean({ value }: { value: unknown }): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value as boolean;
}

export class ListNotificationsQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: NOTIFICATION_LIST_MAX_LIMIT,
    default: NOTIFICATION_LIST_DEFAULT_LIMIT,
    description: 'Tamanho da página (mais recente primeiro)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(NOTIFICATION_LIST_MAX_LIMIT)
  limit?: number = NOTIFICATION_LIST_DEFAULT_LIMIT;

  @ApiPropertyOptional({
    description: 'Cursor opaco da página anterior (`nextCursor`)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Quando true, retorna apenas não lidas',
  })
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  unreadOnly?: boolean;
}
