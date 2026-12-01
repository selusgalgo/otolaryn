import { BadRequestException } from '@nestjs/common';
import { Jimp } from 'jimp';

// Keeps iam.tenants.logo small — these are letterhead logos embedded
// straight into a generated PDF (see PdfService's comment on why: no local
// path/URL loading is allowed there), not photos. 1 MB comfortably fits any
// reasonable logo while keeping the data: URI this turns into well clear of
// Postgres/TypeORM's practical limits for a single text column value. The
// circular crop below inflates the original a little (PNG, transparent
// corners) — checked against the uploaded file, not the processed output,
// since that's the size an admin actually picked.
const MAX_LOGO_BYTES = 1_000_000;

// Hard cap for the FileInterceptor on both logo routes, so an oversized
// upload is cut off while buffering instead of after. Deliberately above
// MAX_LOGO_BYTES so anything in between still gets the friendly Spanish
// message below rather than multer's generic 413.
export const MAX_LOGO_UPLOAD_BYTES = 2 * MAX_LOGO_BYTES;

const MAX_LOGO_SIDE = 4096;

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

// Turns an uploaded logo file into the data: URI stored on Tenant.logo —
// cropped to a centered square and masked into a circle first, so every
// consumer (the Configuración preview, the PDF letterhead in
// clinic-header.util.ts) already gets the shape the letterhead wants
// without re-deriving it on every PDF export. Jimp is pure JS (no native
// bindings, unlike sharp) — deliberately picked after the htmlparser2
// incident (see commit history) made native/ESM-only dependency risk in
// this backend very concrete. Throws a validation error
// the controller doesn't need to spell out itself — shared by
// SettingsController (own clinic) and PlatformController (superadmin, any
// clinic), which both accept the same multipart shape.
export async function logoFileToDataUri(
  file: Express.Multer.File,
): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    throw new BadRequestException(
      'El logo debe ser una imagen PNG, JPEG o WebP',
    );
  }
  if (file.size > MAX_LOGO_BYTES) {
    throw new BadRequestException('El logo no puede superar 1 MB');
  }

  // A 1 MB file can declare an enormous canvas (a "decompression bomb"):
  // decoding 20,000x20,000 pixels takes ~1.6 GB and would take the shared
  // server down for every clinic. Read the declared size from the header
  // first and refuse anything a letterhead logo would never need.
  const dimensions = imageDimensions(file.buffer);
  if (
    !dimensions ||
    dimensions.width > MAX_LOGO_SIDE ||
    dimensions.height > MAX_LOGO_SIDE
  ) {
    throw new BadRequestException(
      `El logo no puede medir más de ${MAX_LOGO_SIDE}×${MAX_LOGO_SIDE} píxeles`,
    );
  }

  const image = await Jimp.read(file.buffer);
  const size = Math.min(image.bitmap.width, image.bitmap.height);
  image.cover({ w: size, h: size });
  image.circle();
  const buffer = await image.getBuffer('image/png');
  return `data:image/png;base64,${buffer.toString('base64')}`;
}

// Width/height as declared in a PNG, JPEG or WebP header, without decoding
// the pixels. Null when the format isn't recognised.
export function imageDimensions(
  buf: Buffer,
): { width: number; height: number } | null {
  // PNG: signature, then the IHDR chunk with width/height as big-endian u32.
  if (
    buf.length >= 24 &&
    buf.readUInt32BE(0) === 0x89504e47 &&
    buf.toString('ascii', 12, 16) === 'IHDR'
  ) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: walk the segments until a start-of-frame marker.
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) return null;
      const marker = buf[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      const length = buf.readUInt16BE(offset + 2);
      const isSof =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isSof) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      if (length < 2) return null;
      offset += 2 + length;
    }
    return null;
  }
  // WebP: RIFF container with a VP8, VP8L or VP8X chunk.
  if (
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      return {
        width: 1 + buf.readUIntLE(24, 3),
        height: 1 + buf.readUIntLE(27, 3),
      };
    }
    if (chunk === 'VP8L') {
      const bits = buf.readUInt32LE(21);
      return {
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
      };
    }
    if (chunk === 'VP8 ') {
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
  }
  return null;
}
