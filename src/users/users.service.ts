import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { resolveUserRole, rolePersistence } from '../common/roles/role-sync';
import { USER_ROLE, type UserRole } from '../common/roles/user-role';
import { Prisma, type User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { PutUserDto } from './dto/put-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserProfileResponseDto } from './dto/user-profile-response.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { resolveDocumentType } from './utils/brazilian-documents';
import { detectProfilePhotoType } from './photo/image-type';
import {
  USER_PHOTO_MAX_BYTES,
  USER_PHOTO_STORAGE,
  USER_PHOTO_URL_TTL_SECONDS,
  type UploadedPhotoFile,
} from './photo/user-photo.constants';
import type { UserPhotoStorage } from './photo/user-photo-storage';

export interface FirebaseIdentityInput {
  firebaseUid: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  /** Applied only when creating a new local profile (ATP-55). */
  role?: UserRole;
}

export interface BootstrapResult {
  created: boolean;
  user: UserResponseDto;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(USER_PHOTO_STORAGE)
    private readonly photoStorage: UserPhotoStorage,
  ) {}

  async create(dto: CreateUserDto): Promise<UserResponseDto> {
    try {
      const roleFields = rolePersistence(dto.role ?? USER_ROLE.USER);
      const user = await this.prisma.user.create({
        data: {
          email: dto.email.trim().toLowerCase(),
          name: dto.name,
          ...roleFields,
        },
      });
      return this.toUserResponse(user);
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async findById(id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
  }

  async findByFirebaseUid(firebaseUid: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { firebaseUid },
    });
  }

  async findByFirebaseUidOrThrow(firebaseUid: string): Promise<User> {
    const user = await this.findByFirebaseUid(firebaseUid);
    if (!user) {
      throw new NotFoundException(
        'Local user profile not found. Call POST /v1/auth/bootstrap first',
      );
    }
    return user;
  }

  /**
   * Creates or synchronizes the local profile for a verified Firebase identity.
   *
   * Policies (ATP-30/31):
   * - Primary key for linkage is `firebaseUid` (never email alone).
   * - Email is provider data: synced from Firebase when safe.
   * - Unverified emails may bootstrap in MVP; sensitive ops may require verified later.
   * - Email collision with a different `firebaseUid` → 409 (no auto-link).
   * - Existing local user with same email and null `firebaseUid` → link (migration path).
   */
  async bootstrapFromFirebase(
    identity: FirebaseIdentityInput,
  ): Promise<BootstrapResult> {
    const firebaseUid = identity.firebaseUid?.trim();
    if (!firebaseUid) {
      throw new BadRequestException('Firebase UID is required');
    }

    const email = identity.email?.trim().toLowerCase();
    if (!email) {
      throw new BadRequestException(
        'Authenticated token must include an email claim',
      );
    }

    const byUid = await this.findByFirebaseUid(firebaseUid);
    if (byUid) {
      const user = await this.syncFromFirebase(byUid, email, identity.name);
      return { created: false, user: this.toUserResponse(user) };
    }

    const byEmail = await this.findByEmail(email);
    if (byEmail) {
      if (byEmail.firebaseUid && byEmail.firebaseUid !== firebaseUid) {
        throw new ConflictException(
          'Email already linked to another Firebase identity',
        );
      }

      if (!byEmail.firebaseUid) {
        try {
          const linked = await this.prisma.user.update({
            where: { id: byEmail.id },
            data: {
              firebaseUid,
              ...(byEmail.name == null && identity.name
                ? { name: identity.name }
                : {}),
            },
          });
          return { created: false, user: this.toUserResponse(linked) };
        } catch (error) {
          this.rethrowUniqueConflict(error);
          throw error;
        }
      }
    }

    try {
      const roleFields = rolePersistence(identity.role ?? USER_ROLE.USER);
      const created = await this.prisma.user.create({
        data: {
          firebaseUid,
          email,
          name: identity.name ?? null,
          ...roleFields,
        },
      });
      return { created: true, user: this.toUserResponse(created) };
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async getMe(firebaseUid: string): Promise<UserProfileResponseDto> {
    const user = await this.findByFirebaseUidOrThrow(firebaseUid);
    return this.toProfile(user);
  }

  async getProfile(
    actorUserId: string,
    id: string,
  ): Promise<UserProfileResponseDto> {
    this.assertSelf(actorUserId, id);
    const user = await this.findById(id);
    return this.toProfile(user);
  }

  async replaceProfile(
    actorUserId: string,
    id: string,
    dto: PutUserDto,
  ): Promise<UserResponseDto> {
    this.assertSelf(actorUserId, id);
    await this.findById(id);

    try {
      const user = await this.prisma.user.update({
        where: { id },
        data: {
          name: dto.name ?? null,
          cnh: dto.cnh ?? null,
          document: dto.document ?? null,
          documentType: this.resolveTypeForWrite(dto.document, dto.documentType),
          phone: dto.phone ?? null,
        },
      });
      return this.toUserResponse(user);
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async updateProfile(
    actorUserId: string,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    this.assertSelf(actorUserId, id);
    await this.findById(id);

    const data: Prisma.UserUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.cnh !== undefined) data.cnh = dto.cnh;
    if (dto.document !== undefined) data.document = dto.document;
    if (dto.documentType !== undefined || dto.document !== undefined) {
      data.documentType = this.resolveTypeForWrite(
        dto.document,
        dto.documentType,
        dto.document === undefined,
      );
    }
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.role !== undefined || dto.isMechanic !== undefined) {
      Object.assign(
        data,
        rolePersistence(
          resolveUserRole({
            role: dto.role,
            isMechanic: dto.isMechanic,
          }),
        ),
      );
    }

    try {
      const user = await this.prisma.user.update({
        where: { id },
        data,
      });
      return this.toUserResponse(user);
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async removeProfile(actorUserId: string, id: string): Promise<void> {
    this.assertSelf(actorUserId, id);
    const user = await this.findById(id);
    await this.prisma.user.delete({ where: { id } });
    // Cascade removes DB rows only; the stored photo must be deleted explicitly.
    if (user.photoPath) {
      await this.deletePhotoObject(user.photoPath);
    }
  }

  /**
   * Replaces the caller's profile photo (ATP-52). Validates the real image type
   * from magic bytes, stores the new object, points the profile at it and only
   * then removes the previous object.
   */
  async replacePhoto(
    actorUserId: string,
    id: string,
    file: UploadedPhotoFile | undefined,
  ): Promise<UserProfileResponseDto> {
    this.assertSelf(actorUserId, id);
    const user = await this.findById(id);

    if (!file?.buffer?.length) {
      throw new BadRequestException('Multipart field "file" is required');
    }
    if (file.size > USER_PHOTO_MAX_BYTES) {
      throw new PayloadTooLargeException(
        `Profile photo must be at most ${USER_PHOTO_MAX_BYTES} bytes`,
      );
    }

    const type = detectProfilePhotoType(file.buffer);
    if (!type) {
      throw new UnsupportedMediaTypeException(
        'Unsupported image type. Use JPEG, PNG or WEBP',
      );
    }

    const nextPath = `users/${user.id}/profile-photo/${randomUUID()}.${type.extension}`;
    await this.photoStorage.upload(nextPath, file.buffer, type.mimeType);

    let updated: User;
    try {
      updated = await this.prisma.user.update({
        where: { id },
        data: { photoPath: nextPath },
      });
    } catch (error) {
      await this.deletePhotoObject(nextPath);
      throw error;
    }

    if (user.photoPath && user.photoPath !== nextPath) {
      await this.deletePhotoObject(user.photoPath);
    }

    return this.toProfile(updated);
  }

  /** Removes the caller's profile photo. Idempotent: no photo → no-op. */
  async removePhoto(actorUserId: string, id: string): Promise<void> {
    this.assertSelf(actorUserId, id);
    const user = await this.findById(id);
    if (!user.photoPath) {
      return;
    }

    await this.prisma.user.update({
      where: { id },
      data: { photoPath: null },
    });
    await this.deletePhotoObject(user.photoPath);
  }

  private async syncFromFirebase(
    user: User,
    email: string,
    name?: string,
  ): Promise<User> {
    const data: Prisma.UserUpdateInput = {};

    if (user.email !== email) {
      const conflict = await this.findByEmail(email);
      if (conflict && conflict.id !== user.id) {
        throw new ConflictException(
          'Email already linked to another Firebase identity',
        );
      }
      data.email = email;
    }

    if (user.name == null && name) {
      data.name = name;
    }

    if (Object.keys(data).length === 0) {
      return user;
    }

    try {
      return await this.prisma.user.update({
        where: { id: user.id },
        data,
      });
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  /** Explicit allowlist: never exposes `photoPath` (internal storage key). */
  private toUserResponse(user: User): UserResponseDto {
    const role = resolveUserRole(user);
    return {
      id: user.id,
      firebaseUid: user.firebaseUid,
      email: user.email,
      name: user.name,
      cnh: user.cnh,
      document: user.document,
      documentType: user.documentType,
      phone: user.phone,
      role,
      isMechanic: role === USER_ROLE.MECHANIC,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private async toProfile(user: User): Promise<UserProfileResponseDto> {
    const role = resolveUserRole(user);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      cnh: user.cnh,
      document: user.document,
      documentType: user.documentType,
      phone: user.phone,
      role,
      isMechanic: role === USER_ROLE.MECHANIC,
      photoUrl: await this.resolvePhotoUrl(user.photoPath),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  /**
   * Signed URL for the photo. A storage outage must not break the profile read,
   * so failures are logged and reported as `null`.
   */
  private async resolvePhotoUrl(photoPath: string | null): Promise<string | null> {
    if (!photoPath) {
      return null;
    }

    try {
      return await this.photoStorage.getReadUrl(
        photoPath,
        USER_PHOTO_URL_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        `Could not sign profile photo URL: ${(error as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Deletes a storage object after the DB already stopped referencing it.
   * Failures are logged, not thrown: the user-facing operation has succeeded.
   */
  private async deletePhotoObject(photoPath: string): Promise<void> {
    try {
      await this.photoStorage.delete(photoPath);
    } catch (error) {
      this.logger.error(
        `Orphaned profile photo object "${photoPath}": ${(error as Error).message}`,
      );
    }
  }

  private assertSelf(actorUserId: string, targetUserId: string): void {
    if (actorUserId !== targetUserId) {
      throw new ForbiddenException(
        'You can only modify or delete your own profile',
      );
    }
  }

  private resolveTypeForWrite(
    document?: string | null,
    documentType?: string | null,
    keepExistingWhenDocumentOmitted = false,
  ): string | null | undefined {
    if (keepExistingWhenDocumentOmitted && document === undefined) {
      return documentType;
    }

    if (document === null) {
      return null;
    }

    if (typeof document === 'string') {
      return resolveDocumentType(document, documentType);
    }

    return documentType ?? null;
  }

  private rethrowUniqueConflict(error: unknown): void {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    ) {
      return;
    }

    const targetHint = `${JSON.stringify(error.meta ?? {})} ${error.message}`.toLowerCase();

    if (targetHint.includes('firebaseuid')) {
      throw new ConflictException('Firebase identity already linked');
    }
    if (targetHint.includes('document')) {
      throw new ConflictException('Document already in use');
    }
    if (targetHint.includes('cnh')) {
      throw new ConflictException('CNH already in use');
    }
    if (targetHint.includes('email')) {
      throw new ConflictException('Email already in use');
    }

    throw new ConflictException('Unique constraint violation');
  }
}
