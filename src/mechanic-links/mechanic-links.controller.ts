import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../common/dto/http-error.dto';
import { Roles } from '../common/roles/roles.decorator';
import { RolesGuard } from '../common/roles/roles.guard';
import { USER_ROLE } from '../common/roles/user-role';
import { CurrentUserId } from '../common/user-context/current-user-id.decorator';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { ListMechanicLinksQueryDto } from './dto/list-mechanic-links.query.dto';
import { MechanicLinkResponseDto } from './dto/mechanic-link-response.dto';
import { RedeemMechanicInviteDto } from './dto/redeem-invite.dto';
import { VehicleIdsDto } from './dto/vehicle-ids.dto';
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
@Controller('mechanic-links')
export class MechanicLinksController {
  constructor(private readonly mechanicLinksService: MechanicLinksService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(USER_ROLE.MECHANIC)
  @UseGuards(RolesGuard)
  @ApiOperation({
    summary: 'Mecânico solicita vínculo com um código de convite',
    description:
      'Cria um vínculo PENDING. Exige papel MECHANIC (`role` / `isMechanic`). ' +
      'Não concede acesso até o proprietário aprovar.',
  })
  @ApiCreatedResponse({ type: MechanicLinkResponseDto })
  @ApiForbiddenResponse({
    description:
      'Sem papel MECHANIC (ROLE_REQUIRED / MECHANIC_PROFILE_REQUIRED)',
    type: HttpErrorResponseDto,
  })
  request(
    @CurrentUserId() mechanicId: string,
    @Body() dto: RedeemMechanicInviteDto,
  ): Promise<MechanicLinkResponseDto> {
    return this.mechanicLinksService.requestLink(mechanicId, dto.inviteCode);
  }

  @Get()
  @ApiOperation({
    summary: 'Lista vínculos em que o usuário é proprietário ou mecânico',
  })
  @ApiOkResponse({ type: MechanicLinkResponseDto, isArray: true })
  list(
    @CurrentUserId() actorId: string,
    @Query() query: ListMechanicLinksQueryDto,
  ): Promise<MechanicLinkResponseDto[]> {
    return this.mechanicLinksService.listLinks(actorId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe de um vínculo (somente participantes)' })
  @ApiOkResponse({ type: MechanicLinkResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  get(
    @CurrentUserId() actorId: string,
    @Param('id') id: string,
  ): Promise<MechanicLinkResponseDto> {
    return this.mechanicLinksService.getLink(actorId, id);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Proprietário aprova o vínculo pendente e concede veículos',
    description:
      'PENDING → ACTIVE. vehicleIds devem pertencer ao proprietário.',
  })
  @ApiOkResponse({ type: MechanicLinkResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  accept(
    @CurrentUserId() ownerId: string,
    @Param('id') id: string,
    @Body() dto: VehicleIdsDto,
  ): Promise<MechanicLinkResponseDto> {
    return this.mechanicLinksService.acceptLink(ownerId, id, dto.vehicleIds);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Proprietário recusa um vínculo pendente (PENDING → REVOKED)',
  })
  @ApiOkResponse({ type: MechanicLinkResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  reject(
    @CurrentUserId() ownerId: string,
    @Param('id') id: string,
  ): Promise<MechanicLinkResponseDto> {
    return this.mechanicLinksService.rejectLink(ownerId, id);
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Encerra o vínculo (PENDING ou ACTIVE → REVOKED)',
    description:
      'Proprietário ou mecânico. Corta o acesso imediatamente; o histórico é mantido.',
  })
  @ApiOkResponse({ type: MechanicLinkResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  revoke(
    @CurrentUserId() actorId: string,
    @Param('id') id: string,
  ): Promise<MechanicLinkResponseDto> {
    return this.mechanicLinksService.revokeLink(actorId, id);
  }

  @Post(':id/vehicles')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Proprietário concede mais veículos em um vínculo ativo',
  })
  @ApiOkResponse({ type: MechanicLinkResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  addVehicles(
    @CurrentUserId() ownerId: string,
    @Param('id') id: string,
    @Body() dto: VehicleIdsDto,
  ): Promise<MechanicLinkResponseDto> {
    return this.mechanicLinksService.addVehicles(ownerId, id, dto.vehicleIds);
  }

  @Delete(':id/vehicles/:vehicleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Proprietário retira a concessão de um veículo (mantém o registro)',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async removeVehicle(
    @CurrentUserId() ownerId: string,
    @Param('id') id: string,
    @Param('vehicleId') vehicleId: string,
  ): Promise<void> {
    await this.mechanicLinksService.removeVehicle(ownerId, id, vehicleId);
  }
}
