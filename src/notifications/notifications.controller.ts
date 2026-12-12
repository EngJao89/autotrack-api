import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../common/dto/http-error.dto';
import { CurrentUserId } from '../common/user-context/current-user-id.decorator';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { ListNotificationsQueryDto } from './dto/list-notifications.query.dto';
import {
  NotificationPreferencesListResponseDto,
  UpdateNotificationPreferencesDto,
} from './dto/notification-preference.dto';
import {
  MarkAllReadResponseDto,
  NotificationListResponseDto,
  NotificationResponseDto,
  UnreadCountResponseDto,
} from './dto/notification-response.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth('bearer')
@ApiHeader({
  name: 'X-User-Id',
  required: false,
  description: 'Adapter local de desenvolvimento (desabilitado em production).',
})
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@UseGuards(UserContextGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista notificações do usuário autenticado',
    description:
      'Ordem mais recente primeiro. Paginação por cursor estável (`nextCursor`). ' +
      'Somente o dono acessa as próprias notificações.',
  })
  @ApiOkResponse({ type: NotificationListResponseDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<NotificationListResponseDto> {
    return this.notificationsService.list(userId, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Contador de notificações não lidas' })
  @ApiOkResponse({ type: UnreadCountResponseDto })
  unreadCount(
    @CurrentUserId() userId: string,
  ): Promise<UnreadCountResponseDto> {
    return this.notificationsService.unreadCount(userId);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marca todas as notificações do usuário como lidas' })
  @ApiOkResponse({ type: MarkAllReadResponseDto })
  markAllRead(
    @CurrentUserId() userId: string,
  ): Promise<MarkAllReadResponseDto> {
    return this.notificationsService.markAllRead(userId);
  }

  @Get('preferences')
  @ApiOperation({
    summary: 'Preferências de notificação por tipo de evento',
    description:
      'Retorna todos os tipos do catálogo. Sem override persistido, usa o default (`isDefault: true`).',
  })
  @ApiOkResponse({ type: NotificationPreferencesListResponseDto })
  async listPreferences(
    @CurrentUserId() userId: string,
  ): Promise<NotificationPreferencesListResponseDto> {
    const items = await this.notificationsService.listPreferences(userId);
    return { items };
  }

  @Put('preferences')
  @ApiOperation({
    summary: 'Atualiza preferências (upsert por eventType)',
    description:
      'Persiste overrides consultados pelo serviço de envio (push) e pela caixa (in-app).',
  })
  @ApiOkResponse({ type: NotificationPreferencesListResponseDto })
  async updatePreferences(
    @CurrentUserId() userId: string,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesListResponseDto> {
    const items = await this.notificationsService.updatePreferences(
      userId,
      dto.items,
    );
    return { items };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Marca uma notificação como lida' })
  @ApiOkResponse({ type: NotificationResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  markRead(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
  ): Promise<NotificationResponseDto> {
    return this.notificationsService.markRead(userId, id);
  }
}
