import { Jimp } from 'jimp';
import { imageDimensions } from './clinic-logo.util';

describe('imageDimensions', () => {
  it.each(['image/png', 'image/jpeg'] as const)(
    'reads the declared size of a %s without decoding it',
    async (mime) => {
      const image = new Jimp({ width: 123, height: 45, color: 0xff0000ff });
      const buffer = await image.getBuffer(mime);
      expect(imageDimensions(buffer)).toEqual({ width: 123, height: 45 });
    },
  );

  it('reads a huge declared PNG canvas from the header alone', () => {
    const header = Buffer.alloc(33);
    header.writeUInt32BE(0x89504e47, 0);
    header.writeUInt32BE(0x0d0a1a0a, 4);
    header.writeUInt32BE(13, 8);
    header.write('IHDR', 12, 'ascii');
    header.writeUInt32BE(20000, 16);
    header.writeUInt32BE(20000, 20);
    expect(imageDimensions(header)).toEqual({ width: 20000, height: 20000 });
  });

  it('returns null for something that is not an image', () => {
    expect(imageDimensions(Buffer.from('not an image at all, really'))).toBe(
      null,
    );
  });
});
