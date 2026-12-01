/** Max accepted profile photo size (bytes). Mobile compresses before upload. */
export const USER_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** Lifetime of the signed read URL returned as `photoUrl`. */
export const USER_PHOTO_URL_TTL_SECONDS = 60 * 60;

export const USER_PHOTO_STORAGE = Symbol('USER_PHOTO_STORAGE');

/** Multipart file as provided by the upload interceptor (memory storage). */
export interface UploadedPhotoFile {
  buffer: Buffer;
  size: number;
  mimetype: string;
  originalname: string;
}
