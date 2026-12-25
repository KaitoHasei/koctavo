import zlib from 'node:zlib';

import { renderIcon } from './scripts/icon.js';

const mark = {
  viewBox: '0 0 100 100',
  strokeWidth: 0,
  shapes: [
    { role: 'stone', points: '0,0 50,0 50,100 0,100' },
    { role: 'accent', points: '50,0 100,0 100,100 50,100' },
  ],
};
const tokens = {
  mark: {
    light: { stone: '#102030', accent: '#000000' },
    dark: { stone: '#C0B0A0', accent: '#E0D000' },
  },
};

function images(icon) {
  return Array.from({ length: icon.readUInt16LE(4) }, (_, at) => {
    const entry = 6 + at * 16;
    const start = icon.readUInt32LE(entry + 12);
    const bytes = icon.subarray(start, start + icon.readUInt32LE(entry + 8));
    return { named: icon[entry] || 256, width: bytes.readUInt32BE(16), bytes };
  });
}

function pixelOf({ width, bytes }, x, y) {
  const start = bytes.indexOf('IDAT') + 4;
  const rows = zlib.inflateSync(bytes.subarray(start, start + bytes.readUInt32BE(start - 8)));
  const at = y * (width * 4 + 1) + 1 + x * 4;
  return [...rows.subarray(at, at + 4)];
}

describe('renderIcon', () => {
  const all = images(renderIcon(mark, tokens));
  const largest = all.at(-1);

  it('holds a picture for each size Windows shows, up to 256', () => {
    expect(all.map(({ named }) => named)).toEqual([16, 24, 32, 48, 64, 128, 256]);
    expect(all.map(({ width }) => width)).toEqual([16, 24, 32, 48, 64, 128, 256]);
  });

  it('draws the mark in its dark colors on a tile of the light one', () => {
    expect(pixelOf(largest, 80, 128)).toEqual([0xc0, 0xb0, 0xa0, 255]);
    expect(pixelOf(largest, 176, 128)).toEqual([0xe0, 0xd0, 0x00, 255]);
    expect(pixelOf(largest, 128, 8)).toEqual([0x10, 0x20, 0x30, 255]);
  });

  it('leaves the corners clear', () => {
    expect(pixelOf(largest, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelOf(largest, 255, 255)).toEqual([0, 0, 0, 0]);
  });

  it('refuses a mark with a stroke, which it would not draw', () => {
    expect(() => renderIcon({ ...mark, strokeWidth: 2 }, tokens)).toThrow('stroke');
  });
});
