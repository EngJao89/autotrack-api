import type { UserPhotoStorage } from '../../src/users/photo/user-photo-storage';

/** In-memory replacement for Firebase Storage in e2e tests. */
export class FakePhotoStorage implements UserPhotoStorage {
  readonly objects = new Map<string, { data: Buffer; contentType: string }>();

  async upload(path: string, data: Buffer, contentType: string): Promise<void> {
    this.objects.set(path, { data, contentType });
  }

  async delete(path: string): Promise<void> {
    this.objects.delete(path);
  }

  async getReadUrl(path: string, ttlSeconds: number): Promise<string> {
    return `https://storage.test/${encodeURIComponent(path)}?ttl=${ttlSeconds}`;
  }
}
