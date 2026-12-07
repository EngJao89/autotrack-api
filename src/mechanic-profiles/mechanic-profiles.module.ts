import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../common/roles/roles.guard';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { MechanicProfilesController } from './mechanic-profiles.controller';
import { MechanicProfilesService } from './mechanic-profiles.service';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule],
  controllers: [MechanicProfilesController],
  providers: [MechanicProfilesService, UserContextGuard, RolesGuard],
  exports: [MechanicProfilesService],
})
export class MechanicProfilesModule {}
