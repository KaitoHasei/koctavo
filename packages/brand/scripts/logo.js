
const { readMark } = require('./mark');

function attribute(tag, name) {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

function readLogo(svg) {
  const mark = readMark(svg);
  const match = /(<text\b[^>]*>)([^<]*)<\/text>/.exec(svg);
  if (!match) throw new Error('assets/logo.svg has no name: add a <text> after the shapes');
  const [, tag, text] = match;
  const fill = attribute(tag, 'fill');
  if (fill !== 'currentColor') {
    throw new Error(`assets/logo.svg: the name is filled with ${fill}; use currentColor`);
  }
  return {
    ...mark,
    wordmark: {
      text: text.trim(),
      x: Number(attribute(tag, 'x')),
      y: Number(attribute(tag, 'y')),
      fontFamily: attribute(tag, 'font-family'),
      fontSize: Number(attribute(tag, 'font-size')),
      letterSpacing: Number(attribute(tag, 'letter-spacing') ?? 0),
    },
  };
}

function renderLogoTs(logo) {
  const w = logo.wordmark;
  return [
    'export const logo = {',
    `  viewBox: '${logo.viewBox}',`,
    `  strokeWidth: ${logo.strokeWidth},`,
    '  shapes: [',
    ...logo.shapes.map((shape) => `    { role: '${shape.role}', points: '${shape.points}' },`),
    '  ],',
    `  wordmark: { text: '${w.text}', x: ${w.x}, y: ${w.y}, fontFamily: "${w.fontFamily}", fontSize: ${w.fontSize}, letterSpacing: ${w.letterSpacing} },`,
    '} as const',
    '',
  ].join('\n');
}

module.exports = { readLogo, renderLogoTs };
