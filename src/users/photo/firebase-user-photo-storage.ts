import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getStorage } from 'firebase-admin/storage';
import { getOrCreateFirebaseAdminApp } from '../../auth/firebase/firebase-token.verifier';
import type { UserPhotoStorage } from './user-photo-storage';

/**
 * Firebase Cloud Storage adapter (ATP-52). Requires `FIREBASE_STORAGE_BUCKET`
 * (e.g. `<project-id>.firebasestorage.app`) and the same service account used
 * for token verification.
 */
@Injectable()
export class FirebaseUserPhotoStorage implements UserPhotoStorage {
  constructor(private readonly configService: ConfigService) {}

  async upload(path: string, data: Buffer, contentType: string): Promise<void> {
    await this.file(path).save(data, {
      resumable: false,
      contentType,
      metadata: { cacheControl: 'private, max-age=0, no-transform' },
    });
  }

  async delete(path: string): Promise<void> {
    await this.file(path).delete({ ignoreNotFound: true });
  }

  async getReadUrl(path: string, ttlSeconds: number): Promise<string> {
    const [url] = await this.file(path).getSignedUrl({
      action: 'read',
      expires: Date.now() + ttlSeconds * 1000,
      version: 'v4',
    });
    return url;
  }

  private file(path: string) {
    const bucketName = this.configService
      .get<string>('FIREBASE_STORAGE_BUCKET')
      ?.trim();
    if (!bucketName) {
      throw new ServiceUnavailableException(
        'Profile photo storage is not configured (FIREBASE_STORAGE_BUCKET)',
      );
    }

    const app = getOrCreateFirebaseAdminApp(this.configService);
    return getStorage(app).bucket(bucketName).file(path);
  }
}
