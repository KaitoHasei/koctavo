import fs from 'node:fs';
import path from 'node:path';

import { readMark, renderMarkTs, renderFavicon } from './scripts/mark.js';
import { readTokens } from './scripts/tokens.js';
import { outputs } from './scripts/generate.js';

const markSvg = fs.readFileSync(path.join(import.meta.dirname, 'assets', 'mark.svg'), 'utf8');
import tokensJson from './tokens.json';

const sample = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 20 80 60">',
  '  <g stroke-linejoin="round" stroke-width="3">',
  '    <polygon fill="currentColor" stroke="currentColor" points="10,70 90,70 80,80"/>',
  '    <polygon fill="var(--brand-mark-accent)" stroke="var(--brand-mark-accent)" points="40,20 60,20 50,30"/>',
  '  </g>',
  '</svg>',
].join('\n');

describe('the mark source', () => {
  it('holds no color value: stones in currentColor, the accent through its variable', () => {
    expect(markSvg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    const parsed = readMark(markSvg);
    expect(parsed.shapes.map((shape) => shape.role)).toEqual(['stone', 'stone', 'accent']);
  });
});

describe('readMark', () => {
  it('reads the viewBox, the stroke width and each shape with its role', () => {
    expect(readMark(sample)).toEqual({
      viewBox: '10 20 80 60',
      strokeWidth: 3,
      shapes: [
        { role: 'stone', points: '10,70 90,70 80,80' },
        { role: 'accent', points: '40,20 60,20 50,30' },
      ],
    });
  });

  it('refuses a hex fill', () => {
    expect(() => readMark(sample.replace('fill="currentColor"', 'fill="#2B2A28"'))).toThrow('color');
  });

  it('refuses a fill that is neither a stone nor the accent', () => {
    expect(() => readMark(sample.replace('fill="currentColor"', 'fill="var(--other)"'))).toThrow(
      'var(--other)',
    );
  });

  it('refuses a stroke that differs from its fill', () => {
    expect(() =>
      readMark(sample.replace('stroke="currentColor"', 'stroke="var(--brand-mark-accent)"')),
    ).toThrow('stroke');
  });

  it('refuses a mark with no shape', () => {
    expect(() => readMark('<svg viewBox="0 0 1 1"></svg>')).toThrow('no shape');
  });
});

describe('renderMarkTs', () => {
  it('exports the viewBox, the stroke width and the shapes as a const object', () => {
    expect(renderMarkTs(readMark(sample))).toContain(
      [
        'export const mark = {',
        "  viewBox: '10 20 80 60',",
        '  strokeWidth: 3,',
        '  shapes: [',
        "    { role: 'stone', points: '10,70 90,70 80,80' },",
        "    { role: 'accent', points: '40,20 60,20 50,30' },",
        '  ],',
        '} as const',
      ].join('\n'),
    );
  });
});

describe('renderFavicon', () => {
  const real = readTokens(tokensJson);
  const tokens = {
    ...real,
    mark: { ...real.mark, light: { stone: '#111111', accent: '#AA7744' } },
  };
  const favicon = renderFavicon(readMark(sample), tokens);

  it('fills each shape with the light mark color of its role', () => {
    expect(favicon).toContain(
      '<polygon fill="#111111" stroke="#111111" points="10,70 90,70 80,80"/>',
    );
    expect(favicon).toContain(
      '<polygon fill="#AA7744" stroke="#AA7744" points="40,20 60,20 50,30"/>',
    );
    expect(favicon).toContain('stroke-width="3"');
  });

  it('is square, centred on the mark', () => {
    expect(favicon).toContain('viewBox="10 10 80 80"');
  });

  it('carries no comment', () => {
    expect(favicon).not.toContain('<!--');
  });

  it('follows a change of the mark colors', () => {
    const changed = { ...tokens, mark: { ...tokens.mark, light: { stone: '#1E3A8A', accent: '#AA7744' } } };
    expect(renderFavicon(readMark(sample), changed)).toContain('fill="#1E3A8A"');
  });
});

describe('outputs', () => {
  it('include the mark, the favicon and the icon', () => {
    expect(Object.keys(outputs(import.meta.dirname)).sort()).toEqual([
      'favicon.svg',
      'icon.ico',
      'logo.ts',
      'mark.ts',
      'tokens.css',
      'tokens.ts',
    ]);
  });
});

describe('font entry', () => {
  it('only loads the self-hosted font', () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, 'font.mjs'), 'utf8');
    const statements = source
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('//'));
    expect(statements).toEqual(["import '@fontsource-variable/lexend'"]);
  });
});
