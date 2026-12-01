import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiUnsupportedMediaTypeResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthGuard } from '../auth/guards/auth.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user';
import { HttpErrorResponseDto } from '../common/dto/http-error.dto';
import { CurrentUserId } from '../common/user-context/current-user-id.decorator';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { CreateUserDto } from './dto/create-user.dto';
import { PutUserDto } from './dto/put-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserProfileResponseDto } from './dto/user-profile-response.dto';
import { UserResponseDto } from './dto/user-response.dto';
import {
  USER_PHOTO_MAX_BYTES,
  type UploadedPhotoFile,
} from './photo/user-photo.constants';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({
    summary: 'Cria um usuário',
    description:
      'Bootstrap local/desenvolvimento. Não aceite senha ou secrets neste contrato. ' +
      'Em produção o app Expo deve usar POST /v1/auth/bootstrap com Bearer Firebase.',
  })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiConflictResponse({
    description: 'E-mail já cadastrado',
    type: HttpErrorResponseDto,
  })
  create(@Body() dto: CreateUserDto): Promise<UserResponseDto> {
    return this.usersService.create(dto);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Retorna o perfil local do usuário autenticado',
    description:
      'Resolve o perfil pelo firebaseUid do token. Retorna 404 se ainda não houve bootstrap.',
  })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  me(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileResponseDto> {
    return this.usersService.getMe(user.firebaseUid);
  }

  @Get(':id')
  @UseGuards(UserContextGuard)
  @ApiBearerAuth('bearer')
  @ApiHeader({
    name: 'X-User-Id',
    required: false,
    description:
      'Adapter local de desenvolvimento (desabilitado em production). Preferir Bearer Firebase.',
  })
  @ApiOperation({
    summary: 'Retorna o perfil do usuário pelo id (somente o próprio usuário)',
    description:
      'Exige autenticação. Retorna apenas o perfil do próprio ator; outro id → 403. ' +
      'Sem firebaseUid na resposta.',
  })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({
    description: 'Usuário não encontrado',
    type: HttpErrorResponseDto,
  })
  findById(
    @CurrentUserId() actorUserId: string,
    @Param('id') id: string,
  ): Promise<UserProfileResponseDto> {
    return this.usersService.getProfile(actorUserId, id);
  }

  @Put(':id')
  @UseGuards(UserContextGuard)
  @ApiBearerAuth('bearer')
  @ApiHeader({
    name: 'X-User-Id',
    required: false,
    description:
      'Adapter local de desenvolvimento (desabilitado em production). Preferir Bearer Firebase.',
  })
  @ApiOperation({
    summary: 'Substitui o perfil do usuário (PUT)',
    description:
      'Substituição completa dos campos mutáveis (name, cnh, document, documentType, phone). ' +
      'Campos omitidos viram null. Email/id/firebaseUid/timestamps não são aceitos. Somente o próprio usuário.',
  })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  replace(
    @CurrentUserId() actorUserId: string,
    @Param('id') id: string,
    @Body() dto: PutUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.replaceProfile(actorUserId, id, dto);
  }

  @Patch(':id')
  @UseGuards(UserContextGuard)
  @ApiBearerAuth('bearer')
  @ApiHeader({
    name: 'X-User-Id',
    required: false,
    description:
      'Adapter local de desenvolvimento (desabilitado em production). Preferir Bearer Firebase.',
  })
  @ApiOperation({
    summary: 'Atualiza parcialmente o perfil (PATCH)',
    description:
      'Altera apenas os campos enviados. null limpa o campo. Somente o próprio usuário.',
  })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  update(
    @CurrentUserId() actorUserId: string,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateProfile(actorUserId, id, dto);
  }

  @Delete(':id')
  @UseGuards(UserContextGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('bearer')
  @ApiHeader({
    name: 'X-User-Id',
    required: false,
    description:
      'Adapter local de desenvolvimento (desabilitado em production). Preferir Bearer Firebase.',
  })
  @ApiOperation({
    summary: 'Remove o usuário (DELETE físico)',
    description:
      'Exclusão física. Veículos e manutenções relacionadas são removidos por CASCADE. Somente o próprio usuário.',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async remove(
    @CurrentUserId() actorUserId: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.usersService.removeProfile(actorUserId, id);
  }

  @Put(':id/photo')
  @UseGuards(UserContextGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: USER_PHOTO_MAX_BYTES, files: 1 },
    }),
  )
  @ApiBearerAuth('bearer')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG ou WEBP até 5 MB',
        },
      },
    },
  })
  @ApiHeader({
    name: 'X-User-Id',
    required: false,
    description:
      'Adapter local de desenvolvimento (desabilitado em production). Preferir Bearer Firebase.',
  })
  @ApiOperation({
    summary: 'Envia ou substitui a foto de perfil (somente o próprio usuário)',
    description:
      'Multipart com campo `file`. O tipo real é validado pelos bytes do arquivo (JPEG/PNG/WEBP). ' +
      'Retorna o perfil com `photoUrl` assinada e temporária.',
  })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiBadRequestResponse({
    description: 'Campo `file` ausente',
    type: HttpErrorResponseDto,
  })
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiPayloadTooLargeResponse({
    description: 'Arquivo acima de 5 MB',
    type: HttpErrorResponseDto,
  })
  @ApiUnsupportedMediaTypeResponse({
    description: 'Formato de imagem não suportado',
    type: HttpErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Armazenamento de fotos não configurado',
    type: HttpErrorResponseDto,
  })
  replacePhoto(
    @CurrentUserId() actorUserId: string,
    @Param('id') id: string,
    @UploadedFile() file: UploadedPhotoFile | undefined,
  ): Promise<UserProfileResponseDto> {
    return this.usersService.replacePhoto(actorUserId, id, file);
  }

  @Delete(':id/photo')
  @UseGuards(UserContextGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('bearer')
  @ApiHeader({
    name: 'X-User-Id',
    required: false,
    description:
      'Adapter local de desenvolvimento (desabilitado em production). Preferir Bearer Firebase.',
  })
  @ApiOperation({
    summary: 'Remove a foto de perfil (somente o próprio usuário)',
    description: 'Idempotente: sem foto também retorna 204.',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async removePhoto(
    @CurrentUserId() actorUserId: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.usersService.removePhoto(actorUserId, id);
  }
}
