import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, UserContextGuard],
  exports: [NotificationsService],
})
export class NotificationsModule {}
