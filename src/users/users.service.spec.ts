import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  USER_PHOTO_MAX_BYTES,
  USER_PHOTO_STORAGE,
} from './photo/user-photo.constants';
import type { UserPhotoStorage } from './photo/user-photo-storage';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      create: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };
  let storageUpload: jest.Mock;
  let storageDelete: jest.Mock;
  let storageGetReadUrl: jest.Mock;

  const user = {
    id: 'user_1',
    firebaseUid: null as string | null,
    email: 'user@example.com',
    name: 'Example User',
    cnh: null,
    document: null,
    documentType: null,
    phone: null,
    photoPath: null as string | null,
    role: 'USER' as const,
    isMechanic: false,
    createdAt: new Date('2026-10-05T20:00:00.000Z'),
    updatedAt: new Date('2026-10-05T20:00:00.000Z'),
  };

  beforeEach(async () => {
    prisma = {
      user: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    storageUpload = jest.fn().mockResolvedValue(undefined);
    storageDelete = jest.fn().mockResolvedValue(undefined);
    storageGetReadUrl = jest
      .fn()
      .mockResolvedValue('https://storage.example/signed');
    const photoStorage: UserPhotoStorage = {
      upload: storageUpload,
      delete: storageDelete,
      getReadUrl: storageGetReadUrl,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: USER_PHOTO_STORAGE, useValue: photoStorage },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  it('creates a user without password', async () => {
    prisma.user.create.mockResolvedValue(user);

    const result = await service.create({
      email: 'user@example.com',
      name: 'Example User',
    });

    expect(prisma.user.create).toHaveBeenCalledWith({
      data: {
        email: 'user@example.com',
        name: 'Example User',
        role: 'USER',
        isMechanic: false,
      },
    });
    expect(result).toMatchObject({
      id: 'user_1',
      email: 'user@example.com',
      role: 'USER',
      isMechanic: false,
    });
    expect(result).not.toHaveProperty('password');
  });

  it('bootstraps a new local profile from Firebase identity', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      ...user,
      firebaseUid: 'firebase-uid',
      name: 'Ada',
    });

    const result = await service.bootstrapFromFirebase({
      firebaseUid: 'firebase-uid',
      email: 'user@example.com',
      name: 'Ada',
    });

    expect(result.created).toBe(true);
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: {
        firebaseUid: 'firebase-uid',
        email: 'user@example.com',
        name: 'Ada',
        role: 'USER',
        isMechanic: false,
      },
    });
  });

  it('syncs existing profile by firebaseUid without recreating', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      ...user,
      firebaseUid: 'firebase-uid',
    });

    const result = await service.bootstrapFromFirebase({
      firebaseUid: 'firebase-uid',
      email: 'user@example.com',
    });

    expect(result.created).toBe(false);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('links local user with same email and null firebaseUid', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(user);
    prisma.user.update.mockResolvedValue({
      ...user,
      firebaseUid: 'firebase-uid',
    });

    const result = await service.bootstrapFromFirebase({
      firebaseUid: 'firebase-uid',
      email: 'user@example.com',
    });

    expect(result.created).toBe(false);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: { firebaseUid: 'firebase-uid' },
    });
  });

  it('rejects email collision with another firebaseUid', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...user,
        firebaseUid: 'other-firebase-uid',
      });

    await expect(
      service.bootstrapFromFirebase({
        firebaseUid: 'firebase-uid',
        email: 'user@example.com',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects bootstrap without email claim', async () => {
    await expect(
      service.bootstrapFromFirebase({ firebaseUid: 'firebase-uid' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('gets me by firebaseUid', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...user,
      firebaseUid: 'firebase-uid',
    });

    const me = await service.getMe('firebase-uid');

    expect(me).toMatchObject({ id: 'user_1' });
    expect(me).not.toHaveProperty('firebaseUid');
  });

  it('gets own profile by id without firebaseUid', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...user,
      firebaseUid: 'firebase-uid',
    });

    const profile = await service.getProfile('user_1', 'user_1');

    expect(profile).toMatchObject({ id: 'user_1', email: user.email });
    expect(profile).not.toHaveProperty('firebaseUid');
  });

  it('forbids reading another user profile by id', async () => {
    await expect(service.getProfile('user_1', 'user_2')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('throws conflict when email is duplicated', async () => {
    const error = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '7.10.0',
      meta: { target: ['email'] },
    });
    prisma.user.create.mockRejectedValue(error);

    await expect(
      service.create({ email: 'user@example.com' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('replaces profile fields for the owner and nulls omitted ones', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.user.update.mockResolvedValue({
      ...user,
      name: 'Nome do usuário',
      document: '52998224725',
      documentType: 'CPF',
      phone: '+5511999999999',
      cnh: null,
    });

    const result = await service.replaceProfile('user_1', 'user_1', {
      name: 'Nome do usuário',
      document: '52998224725',
      documentType: 'CPF',
      phone: '+5511999999999',
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: {
        name: 'Nome do usuário',
        cnh: null,
        document: '52998224725',
        documentType: 'CPF',
        phone: '+5511999999999',
      },
    });
    expect(result).not.toHaveProperty('password');
  });

  it('patches only provided fields', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.user.update.mockResolvedValue({
      ...user,
      phone: '+5511987654321',
    });

    await service.updateProfile('user_1', 'user_1', {
      phone: '+5511987654321',
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: {
        phone: '+5511987654321',
      },
    });
  });

  it('forbids modifying another user profile', async () => {
    await expect(
      service.replaceProfile('user_1', 'user_2', { name: 'Hack' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deletes an owned profile', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.user.delete.mockResolvedValue(user);

    await expect(
      service.removeProfile('user_1', 'user_1'),
    ).resolves.toBeUndefined();
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'user_1' } });
  });

  it('maps document unique conflicts', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.user.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '7.10.0',
        meta: { target: ['document'] },
      }),
    );

    await expect(
      service.updateProfile('user_1', 'user_1', {
        document: '52998224725',
        documentType: 'CPF',
      }),
    ).rejects.toThrow('Document already in use');
  });

  it('finds a user by id', async () => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(service.findById('user_1')).resolves.toEqual(user);
  });

  it('throws not found when user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.findById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('finds a user by normalized email', async () => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(service.findByEmail('  User@Example.com ')).resolves.toEqual(
      user,
    );
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'user@example.com' },
    });
  });
  describe('profile photo', () => {
    const PNG = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(16),
    ]);
    const photoFile = (buffer: Buffer = PNG) => ({
      buffer,
      size: buffer.length,
      mimetype: 'image/png',
      originalname: 'avatar.png',
    });

    it('uploads a new photo, points the profile at it and removes the previous object', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, photoPath: 'users/user_1/profile-photo/old.jpg' });
      prisma.user.update.mockImplementation(async ({ data }) => ({
        ...user,
        ...data,
      }));

      const result = await service.replacePhoto('user_1', 'user_1', photoFile());

      const uploadedPath = storageUpload.mock.calls[0][0];
      expect(uploadedPath).toMatch(/^users\/user_1\/profile-photo\/[0-9a-f-]+\.png$/);
      expect(storageUpload).toHaveBeenCalledWith(uploadedPath, PNG, 'image/png');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user_1' },
        data: { photoPath: uploadedPath },
      });
      expect(storageDelete).toHaveBeenCalledWith('users/user_1/profile-photo/old.jpg');
      expect(result.photoUrl).toBe('https://storage.example/signed');
      expect(result).not.toHaveProperty('photoPath');
    });

    it('detects the type from bytes, ignoring the declared mimetype', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.user.update.mockImplementation(async ({ data }) => ({ ...user, ...data }));
      const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);

      await service.replacePhoto('user_1', 'user_1', {
        ...photoFile(jpeg),
        mimetype: 'image/png',
      });

      expect(storageUpload.mock.calls[0][0]).toMatch(/\.jpg$/);
      expect(storageUpload.mock.calls[0][2]).toBe('image/jpeg');
    });

    it('rejects unsupported content without uploading', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.replacePhoto('user_1', 'user_1', photoFile(Buffer.from('GIF89a....'))),
      ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
      expect(storageUpload).not.toHaveBeenCalled();
    });

    it('rejects a missing file', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.replacePhoto('user_1', 'user_1', undefined),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects files above the size limit', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.replacePhoto('user_1', 'user_1', {
          ...photoFile(),
          size: USER_PHOTO_MAX_BYTES + 1,
        }),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
      expect(storageUpload).not.toHaveBeenCalled();
    });

    it('forbids replacing another user photo', async () => {
      await expect(
        service.replacePhoto('user_1', 'user_2', photoFile()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(storageUpload).not.toHaveBeenCalled();
    });

    it('deletes the uploaded object when the profile update fails', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.user.update.mockRejectedValue(new Error('db down'));

      await expect(
        service.replacePhoto('user_1', 'user_1', photoFile()),
      ).rejects.toThrow('db down');

      const uploadedPath = storageUpload.mock.calls[0][0];
      expect(storageDelete).toHaveBeenCalledWith(uploadedPath);
    });

    it('keeps the profile usable when signing the photo URL fails', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, photoPath: 'users/user_1/profile-photo/a.png' });
      storageGetReadUrl.mockRejectedValue(new Error('signing failed'));

      const me = await service.getProfile('user_1', 'user_1');

      expect(me.photoUrl).toBeNull();
      expect(me).toMatchObject({ id: 'user_1' });
    });

    it('removes the photo idempotently', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, photoPath: 'users/user_1/profile-photo/a.png' });
      prisma.user.update.mockResolvedValue(user);

      await service.removePhoto('user_1', 'user_1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user_1' },
        data: { photoPath: null },
      });
      expect(storageDelete).toHaveBeenCalledWith('users/user_1/profile-photo/a.png');
    });

    it('is a no-op when there is no photo to remove', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await service.removePhoto('user_1', 'user_1');

      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(storageDelete).not.toHaveBeenCalled();
    });

    it('deletes the stored photo when the account is removed', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, photoPath: 'users/user_1/profile-photo/a.png' });
      prisma.user.delete.mockResolvedValue(user);

      await service.removeProfile('user_1', 'user_1');

      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'user_1' } });
      expect(storageDelete).toHaveBeenCalledWith('users/user_1/profile-photo/a.png');
    });

    it('never exposes photoPath in user responses', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, photoPath: 'users/user_1/profile-photo/a.png' });
      prisma.user.update.mockResolvedValue({ ...user, photoPath: 'users/user_1/profile-photo/a.png' });

      const result = await service.updateProfile('user_1', 'user_1', { phone: '+5511999999999' });

      expect(result).not.toHaveProperty('photoPath');
      expect(result).not.toHaveProperty('photoUrl');
    });
  });
});
