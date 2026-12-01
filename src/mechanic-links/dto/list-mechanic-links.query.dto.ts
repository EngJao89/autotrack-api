import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export const MECHANIC_LINK_STATUSES = ['PENDING', 'ACTIVE', 'REVOKED'] as const;

export class ListMechanicLinksQueryDto {
  @ApiPropertyOptional({ enum: MECHANIC_LINK_STATUSES })
  @IsOptional()
  @IsIn(MECHANIC_LINK_STATUSES)
  status?: (typeof MECHANIC_LINK_STATUSES)[number];
}
