import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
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
import { CreateMechanicProfileDto } from './dto/create-mechanic-profile.dto';
import {
  MechanicProfilePublicResponseDto,
  MechanicProfileResponseDto,
} from './dto/mechanic-profile-response.dto';
import { UpdateMechanicProfileDto } from './dto/update-mechanic-profile.dto';
import { MechanicProfilesService } from './mechanic-profiles.service';

@ApiTags('Mechanic profiles')
@ApiBearerAuth('bearer')
@ApiHeader({
  name: 'X-User-Id',
  required: false,
  description: 'Adapter local de desenvolvimento (desabilitado em production).',
})
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@UseGuards(UserContextGuard)
@Controller('mechanic-profiles')
export class MechanicProfilesController {
  constructor(
    private readonly mechanicProfilesService: MechanicProfilesService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(USER_ROLE.MECHANIC)
  @UseGuards(RolesGuard)
  @ApiOperation({
    summary: 'Cria o perfil profissional do mecânico autenticado',
    description:
      'Exige papel MECHANIC. Um perfil por usuário (`409` se já existir).',
  })
  @ApiCreatedResponse({ type: MechanicProfileResponseDto })
  @ApiForbiddenResponse({
    description: 'Sem papel MECHANIC (ROLE_REQUIRED)',
    type: HttpErrorResponseDto,
  })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  create(
    @CurrentUserId() userId: string,
    @Body() dto: CreateMechanicProfileDto,
  ): Promise<MechanicProfileResponseDto> {
    return this.mechanicProfilesService.create(userId, dto);
  }

  @Get('me')
  @Roles(USER_ROLE.MECHANIC)
  @UseGuards(RolesGuard)
  @ApiOperation({
    summary: 'Consulta o próprio perfil profissional (visão completa)',
    description: 'Exige papel MECHANIC. `404` se ainda não foi criado.',
  })
  @ApiOkResponse({ type: MechanicProfileResponseDto })
  @ApiForbiddenResponse({
    description: 'Sem papel MECHANIC (ROLE_REQUIRED)',
    type: HttpErrorResponseDto,
  })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  getMe(
    @CurrentUserId() userId: string,
  ): Promise<MechanicProfileResponseDto> {
    return this.mechanicProfilesService.getMe(userId);
  }

  @Patch('me')
  @Roles(USER_ROLE.MECHANIC)
  @UseGuards(RolesGuard)
  @ApiOperation({
    summary: 'Atualiza parcialmente o próprio perfil profissional',
    description:
      'Exige papel MECHANIC. Campos omitidos permanecem; `null` limpa ' +
      '(especialidades → lista vazia). `displayName` não pode ser nulo.',
  })
  @ApiOkResponse({ type: MechanicProfileResponseDto })
  @ApiForbiddenResponse({
    description: 'Sem papel MECHANIC (ROLE_REQUIRED)',
    type: HttpErrorResponseDto,
  })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  updateMe(
    @CurrentUserId() userId: string,
    @Body() dto: UpdateMechanicProfileDto,
  ): Promise<MechanicProfileResponseDto> {
    return this.mechanicProfilesService.updateMe(userId, dto);
  }

  @Get(':userId')
  @ApiOperation({
    summary: 'Consulta perfil profissional por userId',
    description:
      'Self → visão completa (com documento). Proprietário com vínculo ACTIVE → ' +
      'visão pública (sem documento). Demais casos → `404`.',
  })
  @ApiOkResponse({
    description:
      'MechanicProfileResponseDto (self) ou MechanicProfilePublicResponseDto (owner)',
    schema: {
      oneOf: [
        { $ref: '#/components/schemas/MechanicProfileResponseDto' },
        { $ref: '#/components/schemas/MechanicProfilePublicResponseDto' },
      ],
    },
  })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  getByUserId(
    @CurrentUserId() actorId: string,
    @Param('userId') userId: string,
  ): Promise<
    MechanicProfileResponseDto | MechanicProfilePublicResponseDto
  > {
    return this.mechanicProfilesService.getByUserId(actorId, userId);
  }
}
