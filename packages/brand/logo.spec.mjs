import fs from 'node:fs';
import path from 'node:path';

import { readLogo, renderLogoTs } from './scripts/logo.js';
import { readMark } from './scripts/mark.js';
import { outputs } from './scripts/generate.js';

const logoSvg = fs.readFileSync(path.join(import.meta.dirname, 'assets', 'logo.svg'), 'utf8');
const markSvg = fs.readFileSync(path.join(import.meta.dirname, 'assets', 'mark.svg'), 'utf8');

const sample = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100">',
  '  <g stroke-linejoin="round" stroke-width="3">',
  '    <polygon fill="currentColor" stroke="currentColor" points="10,70 90,70 80,80"/>',
  '    <polygon fill="var(--brand-mark-accent)" stroke="var(--brand-mark-accent)" points="40,20 60,20 50,30"/>',
  '  </g>',
  `  <text x="122" y="90" fill="currentColor" font-family="'Iowan Old Style',Georgia,serif" font-size="64" letter-spacing="1">app</text>`,
  '</svg>',
].join('\n');

describe('the logo source', () => {
  it('holds no color value: stones and name in currentColor, the accent through its variable', () => {
    expect(logoSvg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(readLogo(logoSvg).wordmark.text).toBe('Koctavo');
  });

  it('draws the same stones as the mark', () => {
    expect(readLogo(logoSvg).shapes).toEqual(readMark(markSvg).shapes);
  });
});

describe('readLogo', () => {
  it('reads the mark part and the name', () => {
    expect(readLogo(sample)).toEqual({
      viewBox: '0 0 300 100',
      strokeWidth: 3,
      shapes: [
        { role: 'stone', points: '10,70 90,70 80,80' },
        { role: 'accent', points: '40,20 60,20 50,30' },
      ],
      wordmark: {
        text: 'app',
        x: 122,
        y: 90,
        fontFamily: "'Iowan Old Style',Georgia,serif",
        fontSize: 64,
        letterSpacing: 1,
      },
    });
  });

  it('refuses a name in a color of its own', () => {
    expect(() => readLogo(sample.replace('<text x="122" y="90" fill="currentColor"', '<text x="122" y="90" fill="#2B2A28"'))).toThrow(
      'color',
    );
  });

  it('refuses a name not drawn in currentColor', () => {
    expect(() => readLogo(sample.replace('y="90" fill="currentColor"', 'y="90" fill="var(--x)"'))).toThrow(
      'currentColor',
    );
  });

  it('refuses a logo without a name', () => {
    expect(() => readLogo(sample.replace(/<text[^]*<\/text>/, ''))).toThrow('name');
  });
});

describe('renderLogoTs', () => {
  it('exports the mark part and the name as a const object', () => {
    const ts = renderLogoTs(readLogo(sample));
    expect(ts).toContain('export const logo = {');
    expect(ts).toContain("  viewBox: '0 0 300 100',");
    expect(ts).toContain("    { role: 'accent', points: '40,20 60,20 50,30' },");
    expect(ts).toContain(
      "  wordmark: { text: 'app', x: 122, y: 90, fontFamily: \"'Iowan Old Style',Georgia,serif\", fontSize: 64, letterSpacing: 1 },",
    );
    expect(ts).toMatch(/} as const\n$/);
  });
});

describe('outputs', () => {
  it('include the logo', () => {
    expect(Object.keys(outputs(import.meta.dirname))).toContain('logo.ts');
  });
});
