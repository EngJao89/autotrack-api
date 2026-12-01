export interface ProfilePhotoType {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50]; // "WEBP"

function startsWith(buffer: Buffer, signature: number[], offset = 0): boolean {
  if (buffer.length < offset + signature.length) return false;
  return signature.every((byte, index) => buffer[offset + index] === byte);
}

/**
 * Detects the image type from magic bytes. The client-declared mimetype and
 * filename are intentionally ignored: only JPEG, PNG and WEBP are accepted.
 */
export function detectProfilePhotoType(
  buffer: Buffer,
): ProfilePhotoType | null {
  if (startsWith(buffer, JPEG_SIGNATURE)) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  if (startsWith(buffer, PNG_SIGNATURE)) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  if (startsWith(buffer, RIFF_MAGIC) && startsWith(buffer, WEBP_MAGIC, 8)) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}
