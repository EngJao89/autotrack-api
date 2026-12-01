import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FirebaseUserPhotoStorage } from './firebase-user-photo-storage';

const fileMock = {
  save: jest.fn(),
  delete: jest.fn(),
  getSignedUrl: jest.fn(),
};
const mockBucket = jest.fn((_name: string) => ({
  file: (_path: string) => fileMock,
}));

jest.mock('firebase-admin/storage', () => ({
  getStorage: () => ({ bucket: (name: string) => mockBucket(name) }),
}));

jest.mock('../../auth/firebase/firebase-token.verifier', () => ({
  getOrCreateFirebaseAdminApp: () => ({ name: 'test-app' }),
}));

function createStorage(env: Record<string, string | undefined>) {
  const config = {
    get: (key: string) => env[key],
  } as unknown as ConfigService;
  return new FirebaseUserPhotoStorage(config);
}

describe('FirebaseUserPhotoStorage', () => {
  it('fails with 503 when the bucket is not configured', async () => {
    const storage = createStorage({});

    await expect(
      storage.upload(
        'users/u1/profile-photo/a.png',
        Buffer.from('x'),
        'image/png',
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(mockBucket).not.toHaveBeenCalled();
  });

  it('uploads to the configured bucket as a non-resumable private object', async () => {
    const storage = createStorage({
      FIREBASE_STORAGE_BUCKET: ' photos-bucket ',
    });
    const data = Buffer.from('img');

    await storage.upload('users/u1/profile-photo/a.png', data, 'image/png');

    expect(mockBucket).toHaveBeenCalledWith('photos-bucket');
    expect(fileMock.save).toHaveBeenCalledWith(data, {
      resumable: false,
      contentType: 'image/png',
      metadata: { cacheControl: 'private, max-age=0, no-transform' },
    });
  });

  it('signs read URLs with the requested TTL', async () => {
    const storage = createStorage({ FIREBASE_STORAGE_BUCKET: 'photos-bucket' });
    fileMock.getSignedUrl.mockResolvedValue(['https://signed.example/a']);
    const before = Date.now();

    const url = await storage.getReadUrl('users/u1/profile-photo/a.png', 3600);

    expect(url).toBe('https://signed.example/a');
    const options = fileMock.getSignedUrl.mock.calls[0][0];
    expect(options.action).toBe('read');
    expect(options.expires).toBeGreaterThanOrEqual(before + 3600 * 1000);
    expect(options.expires).toBeLessThanOrEqual(Date.now() + 3600 * 1000);
  });

  it('deletes ignoring not-found objects', async () => {
    const storage = createStorage({ FIREBASE_STORAGE_BUCKET: 'photos-bucket' });

    await storage.delete('users/u1/profile-photo/a.png');

    expect(fileMock.delete).toHaveBeenCalledWith({ ignoreNotFound: true });
  });
});
