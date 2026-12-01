/**
 * Port for the object storage that holds profile photos.
 * The database keeps only the object `path`; read access is granted through
 * short-lived signed URLs (the bucket is never public).
 */
export interface UserPhotoStorage {
  upload(path: string, data: Buffer, contentType: string): Promise<void>;
  delete(path: string): Promise<void>;
  getReadUrl(path: string, ttlSeconds: number): Promise<string>;
}
