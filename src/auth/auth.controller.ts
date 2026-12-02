import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../common/dto/http-error.dto';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { AuthErrorResponseDto } from './dto/auth-error.dto';
import { AuthUserResponseDto } from './dto/auth-user.dto';
import { BootstrapDto } from './dto/bootstrap.dto';
import { BootstrapResponseDto } from './dto/bootstrap-response.dto';
import { AuthGuard } from './guards/auth.guard';
import type { AuthenticatedUser } from './interfaces/authenticated-user';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Retorna claims do token e vínculo local',
    description:
      'Valida o Firebase ID Token e devolve firebaseUid/email/emailVerified e localUserId quando o perfil já foi bootstrapped.',
  })
  @ApiOkResponse({ type: AuthUserResponseDto })
  @ApiUnauthorizedResponse({ type: AuthErrorResponseDto })
  me(@CurrentUser() user: AuthenticatedUser): Promise<AuthUserResponseDto> {
    return this.authService.getProfile(user);
  }

  @Post('bootstrap')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Cria ou sincroniza o perfil local do usuário autenticado',
    description:
      'Identidade vem do Bearer token (firebaseUid). ' +
      'Na primeira autenticação cria o perfil mínimo (role default USER, ou o `role` do body). ' +
      'Nas seguintes sincroniza e-mail quando seguro e **ignora** `role` do body — ' +
      'mudança de papel depois do cadastro é só via PATCH /v1/users/:id (ATP-55).',
  })
  @ApiBody({ type: BootstrapDto, required: false })
  @ApiOkResponse({ type: BootstrapResponseDto })
  @ApiUnauthorizedResponse({ type: AuthErrorResponseDto })
  @ApiConflictResponse({
    description: 'Colisão de e-mail com outra identidade Firebase',
    type: HttpErrorResponseDto,
  })
  bootstrap(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BootstrapDto = {},
  ): Promise<BootstrapResponseDto> {
    return this.authService.bootstrap(user, dto.role);
  }
}
