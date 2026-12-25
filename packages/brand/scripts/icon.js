const zlib = require('node:zlib');

const SIZES = [16, 24, 32, 48, 64, 128, 256];
const CORNER = 0.22;
const MARK_SHARE = 0.8;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const RGBA = 6;

const samplesFor = (size) => (size < 128 ? 8 : 4);
const channels = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

function onTile(x, y) {
  const dx = Math.max(CORNER - x, x - (1 - CORNER), 0);
  const dy = Math.max(CORNER - y, y - (1 - CORNER), 0);
  return Math.hypot(dx, dy) <= CORNER;
}

function inPolygon(points, x, y) {
  let isInside = false;
  points.forEach(([x1, y1], at) => {
    const [x2, y2] = points[(at + 1) % points.length];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) isInside = !isInside;
  });
  return isInside;
}

function placed(mark) {
  const [left, top, width, height] = mark.viewBox.split(/\s+/).map(Number);
  const scale = MARK_SHARE / Math.max(width, height);
  return mark.shapes.map(({ role, points }) => ({
    role,
    points: points.split(/\s+/).map((pair) => {
      const [x, y] = pair.split(',').map(Number);
      return [0.5 + (x - left - width / 2) * scale, 0.5 + (y - top - height / 2) * scale];
    }),
  }));
}

function pixels(size, shapes, paint) {
  const samples = samplesFor(size);
  const colorAt = (x, y) => {
    if (!onTile(x, y)) return null;
    return paint[shapes.findLast(({ points }) => inPolygon(points, x, y))?.role ?? 'tile'];
  };
  const data = Buffer.alloc(size * size * 4);
  const step = 1 / (size * samples);
  for (let pixel = 0; pixel < size * size; pixel += 1) {
    const sum = [0, 0, 0];
    let covered = 0;
    for (let sample = 0; sample < samples * samples; sample += 1) {
      const column = (pixel % size) * samples + (sample % samples);
      const row = Math.floor(pixel / size) * samples + Math.floor(sample / samples);
      const color = colorAt((column + 0.5) * step, (row + 0.5) * step);
      if (!color) continue;
      covered += 1;
      color.forEach((value, channel) => (sum[channel] += value));
    }
    if (covered === 0) continue;
    sum.forEach((total, channel) => (data[pixel * 4 + channel] = Math.round(total / covered)));
    data[pixel * 4 + 3] = Math.round((covered * 255) / (samples * samples));
  }
  return data;
}

function chunk(type, body) {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const framed = Buffer.alloc(named.length + 8);
  framed.writeUInt32BE(body.length, 0);
  named.copy(framed, 4);
  framed.writeUInt32BE(zlib.crc32(named), named.length + 4);
  return framed;
}

function png(size, data) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = RGBA;
  const rows = Array.from({ length: size }, (_, row) =>
    Buffer.concat([Buffer.from([0]), data.subarray(row * size * 4, (row + 1) * size * 4)]),
  );
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function ico(images) {
  const directory = Buffer.alloc(6 + images.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);
  let offset = directory.length;
  images.forEach(({ size, bytes }, at) => {
    const entry = 6 + at * 16;
    directory[entry] = size % 256;
    directory[entry + 1] = size % 256;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(bytes.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += bytes.length;
  });
  return Buffer.concat([directory, ...images.map(({ bytes }) => bytes)]);
}

function renderIcon(mark, tokens) {
  if (mark.strokeWidth !== 0) throw new Error('The icon draws no stroke: give assets/mark.svg a stroke-width of 0');
  const { light, dark } = tokens.mark;
  const paint = { tile: channels(light.stone), stone: channels(dark.stone), accent: channels(dark.accent) };
  const shapes = placed(mark);
  return ico(SIZES.map((size) => ({ size, bytes: png(size, pixels(size, shapes, paint)) })));
}

module.exports = { renderIcon };
