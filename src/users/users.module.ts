import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UserContextGuard } from '../common/user-context/user-context.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { FirebaseUserPhotoStorage } from './photo/firebase-user-photo-storage';
import { USER_PHOTO_STORAGE } from './photo/user-photo.constants';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [PrismaModule, forwardRef(() => AuthModule)],
  controllers: [UsersController],
  providers: [
    UsersService,
    UserContextGuard,
    { provide: USER_PHOTO_STORAGE, useClass: FirebaseUserPhotoStorage },
  ],
  exports: [UsersService],
})
export class UsersModule {}
