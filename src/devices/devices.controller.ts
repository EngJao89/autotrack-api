import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../common/dto/http-error.dto';
import { CurrentUserId } from '../common/user-context/current-user-id.decorator';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { DevicesService } from './devices.service';
import {
  DeviceListResponseDto,
  DeviceResponseDto,
  UnregisterDeviceResponseDto,
} from './dto/device-response.dto';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { UnregisterDeviceDto } from './dto/unregister-device.dto';

@ApiTags('Devices')
@ApiBearerAuth('bearer')
@ApiHeader({
  name: 'X-User-Id',
  required: false,
  description: 'Adapter local de desenvolvimento (desabilitado em production).',
})
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@UseGuards(UserContextGuard)
@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Put()
  @ApiOperation({
    summary: 'Registra ou atualiza o dispositivo para push',
    description:
      'Operação idempotente pelo `pushToken`. O userId vem do ator autenticado. ' +
      'Se o token estiver ativo em outra conta, reatribui ao usuário atual e desativa o vínculo anterior.',
  })
  @ApiOkResponse({ type: DeviceResponseDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  register(
    @CurrentUserId() userId: string,
    @Body() dto: RegisterDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devicesService.register(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Lista dispositivos ativos do usuário autenticado',
  })
  @ApiOkResponse({ type: DeviceListResponseDto })
  list(@CurrentUserId() userId: string): Promise<DeviceListResponseDto> {
    return this.devicesService.listActive(userId);
  }

  @Post('unregister')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Desativa dispositivo (logout)',
    description:
      'Informe `pushToken` e/ou `deviceId`. Idempotente. Use ao sair da conta no app.',
  })
  @ApiOkResponse({ type: UnregisterDeviceResponseDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  unregister(
    @CurrentUserId() userId: string,
    @Body() dto: UnregisterDeviceDto,
  ): Promise<UnregisterDeviceResponseDto> {
    return this.devicesService.unregister(userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove (desativa) um dispositivo pelo id',
    description: 'Somente o dono. Já inativo → no-op 204. Outro usuário → 404.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async remove(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.devicesService.remove(userId, id);
  }
}
