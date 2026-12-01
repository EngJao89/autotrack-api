import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../common/dto/http-error.dto';
import { CurrentUserId } from '../common/user-context/current-user-id.decorator';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { MechanicInviteResponseDto } from './dto/mechanic-link-response.dto';
import { MechanicLinksService } from './mechanic-links.service';

@ApiTags('Mechanic links')
@ApiBearerAuth('bearer')
@ApiHeader({
  name: 'X-User-Id',
  required: false,
  description: 'Adapter local de desenvolvimento (desabilitado em production).',
})
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@UseGuards(UserContextGuard)
@Controller('mechanic-invites')
export class MechanicInvitesController {
  constructor(private readonly mechanicLinksService: MechanicLinksService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Gera um código de convite para um mecânico (24 h, uso único)',
    description:
      'O código é exibido apenas nesta resposta. O mecânico o informa em POST /v1/mechanic-links; ' +
      'o vínculo só vira ativo depois da sua aprovação e da escolha dos veículos.',
  })
  @ApiCreatedResponse({ type: MechanicInviteResponseDto })
  create(@CurrentUserId() ownerId: string): Promise<MechanicInviteResponseDto> {
    return this.mechanicLinksService.createInvite(ownerId);
  }
}
