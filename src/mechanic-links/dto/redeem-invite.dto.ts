import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class RedeemMechanicInviteDto {
  @ApiProperty({
    example: 'ABCDE-FGHJK',
    description: 'Código entregue pelo proprietário',
  })
  @IsString()
  @Length(8, 32)
  inviteCode!: string;
}
