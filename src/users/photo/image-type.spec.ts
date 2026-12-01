import { detectProfilePhotoType } from './image-type';

describe('detectProfilePhotoType', () => {
  it('detects JPEG by SOI marker', () => {
    expect(
      detectProfilePhotoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])),
    ).toEqual({ mimeType: 'image/jpeg', extension: 'jpg' });
  });

  it('detects PNG by full signature', () => {
    expect(
      detectProfilePhotoType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      ),
    ).toEqual({ mimeType: 'image/png', extension: 'png' });
  });

  it('detects WEBP by RIFF container and WEBP form type', () => {
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x24, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP'),
      Buffer.alloc(8),
    ]);

    expect(detectProfilePhotoType(webp)).toEqual({
      mimeType: 'image/webp',
      extension: 'webp',
    });
  });

  it('rejects RIFF containers that are not WEBP (e.g. WAV)', () => {
    const wav = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WAVE'),
    ]);

    expect(detectProfilePhotoType(wav)).toBeNull();
  });

  it('rejects unsupported formats such as GIF and SVG', () => {
    expect(detectProfilePhotoType(Buffer.from('GIF89a......'))).toBeNull();
    expect(
      detectProfilePhotoType(Buffer.from('<svg xmlns="..."/>')),
    ).toBeNull();
  });

  it('rejects empty and truncated buffers without throwing', () => {
    expect(detectProfilePhotoType(Buffer.alloc(0))).toBeNull();
    expect(detectProfilePhotoType(Buffer.from([0x89, 0x50, 0x4e]))).toBeNull();
    expect(detectProfilePhotoType(Buffer.from('RIFF'))).toBeNull();
  });
});
