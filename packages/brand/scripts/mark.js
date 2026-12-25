

const ROLE_BY_PAINT = {
  currentColor: 'stone',
  'var(--brand-mark-accent)': 'accent',
};

function attribute(tag, name) {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

function readMark(svg) {
  if (/#[0-9a-f]{3,8}\b/i.test(svg)) {
    throw new Error('assets/mark.svg must hold no color value: use currentColor and the variable');
  }
  const svgTag = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
  const group = /<g\b[^>]*>/.exec(svg)?.[0] ?? '';
  const polygons = svg.match(/<polygon\b[^>]*>/g) ?? [];
  if (polygons.length === 0) throw new Error('assets/mark.svg has no shape');
  const shapes = polygons.map((tag) => {
    const fill = attribute(tag, 'fill');
    const role = ROLE_BY_PAINT[fill];
    if (!role) {
      throw new Error(`assets/mark.svg: a shape is filled with ${fill}; use currentColor or var(--brand-mark-accent)`);
    }
    const stroke = attribute(tag, 'stroke');
    if (stroke !== undefined && stroke !== fill) {
      throw new Error(`assets/mark.svg: a shape's stroke ${stroke} differs from its fill ${fill}`);
    }
    return { role, points: attribute(tag, 'points') };
  });
  return {
    viewBox: attribute(svgTag, 'viewBox'),
    strokeWidth: Number(attribute(group, 'stroke-width') ?? 0),
    shapes,
  };
}

function renderMarkTs(mark) {
  return [
    'export const mark = {',
    `  viewBox: '${mark.viewBox}',`,
    `  strokeWidth: ${mark.strokeWidth},`,
    '  shapes: [',
    ...mark.shapes.map((shape) => `    { role: '${shape.role}', points: '${shape.points}' },`),
    '  ],',
    '} as const',
    '',
  ].join('\n');
}

function squareViewBox(viewBox) {
  const [x, y, width, height] = viewBox.split(/\s+/).map(Number);
  const side = Math.max(width, height);
  const cx = x + width / 2;
  const cy = y + height / 2;
  return [cx - side / 2, cy - side / 2, side, side].join(' ');
}

function renderFavicon(mark, tokens) {
  const colors = tokens.mark.light;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${squareViewBox(mark.viewBox)}">`,
    `<g stroke-linejoin="round" stroke-width="${mark.strokeWidth}">`,
    ...mark.shapes.map((shape) => {
      const color = colors[shape.role];
      return `<polygon fill="${color}" stroke="${color}" points="${shape.points}"/>`;
    }),
    '</g>',
    '</svg>',
    '',
  ].join('\n');
}

module.exports = { readMark, renderMarkTs, renderFavicon };
