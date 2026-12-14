import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule],
  controllers: [DevicesController],
  providers: [DevicesService, UserContextGuard],
  exports: [DevicesService],
})
export class DevicesModule {}
