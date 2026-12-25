import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { renderCss, renderTs, outputs } from './scripts/generate.js';

const fixture = {
  light: {
    primary: '#111111',
    primaryForeground: '#EEEEEE',
    destructive: '#DD0000',
    success: '#007700',
    warning: '#885500',
  },
  dark: {
    primary: '#DDDDDD',
    primaryForeground: '#222222',
    destructive: '#FF6666',
    success: '#33DD99',
    warning: '#FFBB22',
  },
  mark: {
    light: { stone: '#333333', accent: '#AA7744' },
    dark: { stone: '#EEEEEE', accent: '#BB8855' },
  },
  font: { family: 'Geist Variable', stack: ['Geist Variable', 'system-ui', 'sans-serif'] },
};

function evaluateTs(source) {
  const js = source.replace(/^export const (\w+) =/m, 'exports.$1 =').replace(/ as const;?$/m, ';');
  const sandbox = { exports: {} };
  vm.runInNewContext(js, sandbox);
  return sandbox.exports;
}

describe('renderCss', () => {
  const css = renderCss(fixture);

  it('puts the light values on :root and the dark ones on .dark', () => {
    expect(css).toContain(
      [
        ':root {',
        '  --brand-primary: #111111;',
        '  --brand-primary-foreground: #EEEEEE;',
        '  --brand-destructive: #DD0000;',
        '  --brand-success: #007700;',
        '  --brand-warning: #885500;',
        '  --brand-mark-stone: #333333;',
        '  --brand-mark-accent: #AA7744;',
        "  --brand-font-sans: 'Geist Variable', system-ui, sans-serif;",
        '}',
      ].join('\n'),
    );
    expect(css).toContain(
      [
        '.dark {',
        '  --brand-primary: #DDDDDD;',
        '  --brand-primary-foreground: #222222;',
        '  --brand-destructive: #FF6666;',
        '  --brand-success: #33DD99;',
        '  --brand-warning: #FFBB22;',
        '  --brand-mark-stone: #EEEEEE;',
        '  --brand-mark-accent: #BB8855;',
        '}',
      ].join('\n'),
    );
  });

  it('carries no comment', () => {
    expect(css).not.toMatch(/\/\*/);
  });
});

describe('renderTs', () => {
  const ts = renderTs(fixture);

  it('exports the same values as a const object', () => {
    expect(evaluateTs(ts).brand).toEqual({
      light: fixture.light,
      dark: fixture.dark,
      mark: fixture.mark,
      font: { family: 'Geist Variable', sans: "'Geist Variable', system-ui, sans-serif" },
    });
    expect(ts).toMatch(/ as const\n$/);
  });

  it('carries no comment', () => {
    expect(ts).not.toMatch(/^\s*\/\//m);
  });
});

describe('outputs', () => {
  const root = import.meta.dirname;

  it('renders the same bytes twice', () => {
    expect(outputs(root)).toEqual(outputs(root));
  });

  it('the committed generated files are current', () => {
    const expected = outputs(root);
    const dir = path.join(root, 'generated');
    expect(fs.readdirSync(dir).sort()).toEqual(Object.keys(expected).sort());
    for (const [name, content] of Object.entries(expected)) {
      const onDisk = fs.readFileSync(path.join(dir, name));
      if (!onDisk.equals(Buffer.from(content))) {
        throw new Error(`generated/${name} is stale: run pnpm --filter @app/brand generate`);
      }
    }
  });
});
