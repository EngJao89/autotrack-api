import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../common/roles/roles.guard';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { MechanicInvitesController } from './mechanic-invites.controller';
import { MechanicLinksController } from './mechanic-links.controller';
import { MechanicLinksService } from './mechanic-links.service';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule],
  controllers: [MechanicInvitesController, MechanicLinksController],
  providers: [MechanicLinksService, UserContextGuard, RolesGuard],
  exports: [MechanicLinksService],
})
export class MechanicLinksModule {}
