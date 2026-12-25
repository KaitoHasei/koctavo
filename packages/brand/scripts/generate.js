#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { renderIcon } = require('./icon');
const { readLogo, renderLogoTs } = require('./logo');
const { readMark, renderMarkTs, renderFavicon } = require('./mark');
const { readTokens } = require('./tokens');

const ROLES = [
  ['primary', 'primary'],
  ['primaryForeground', 'primary-foreground'],
  ['destructive', 'destructive'],
  ['success', 'success'],
  ['warning', 'warning'],
];

function fontStack(stack) {
  return stack.map((family) => (/\s/.test(family) ? `'${family}'` : family)).join(', ');
}

function cssBlock(selector, mode, mark, extra = []) {
  const lines = ROLES.map(([key, name]) => `  --brand-${name}: ${mode[key]};`);
  const markLines = [`  --brand-mark-stone: ${mark.stone};`, `  --brand-mark-accent: ${mark.accent};`];
  return [`${selector} {`, ...lines, ...markLines, ...extra, '}'].join('\n');
}

function renderCss(tokens) {
  const font = `  --brand-font-sans: ${fontStack(tokens.font.stack)};`;
  return [
    cssBlock(':root', tokens.light, tokens.mark.light, [font]),
    '',
    cssBlock('.dark', tokens.dark, tokens.mark.dark),
    '',
  ].join('\n');
}

function tsMode(mode) {
  return ROLES.map(([key]) => `    ${key}: '${mode[key]}',`).join('\n');
}

function renderTs(tokens) {
  return [
    'export const brand = {',
    '  light: {',
    tsMode(tokens.light),
    '  },',
    '  dark: {',
    tsMode(tokens.dark),
    '  },',
    '  mark: {',
    `    light: { stone: '${tokens.mark.light.stone}', accent: '${tokens.mark.light.accent}' },`,
    `    dark: { stone: '${tokens.mark.dark.stone}', accent: '${tokens.mark.dark.accent}' },`,
    '  },',
    '  font: {',
    `    family: '${tokens.font.family}',`,
    `    sans: "${fontStack(tokens.font.stack)}",`,
    '  },',
    '} as const',
    '',
  ].join('\n');
}

function outputs(root) {
  const tokens = readTokens(JSON.parse(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8')));
  const mark = readMark(fs.readFileSync(path.join(root, 'assets', 'mark.svg'), 'utf8'));
  return {
    'tokens.css': renderCss(tokens),
    'tokens.ts': renderTs(tokens),
    'mark.ts': renderMarkTs(mark),
    'favicon.svg': renderFavicon(mark, tokens),
    'icon.ico': renderIcon(mark, tokens),
    'logo.ts': renderLogoTs(readLogo(fs.readFileSync(path.join(root, 'assets', 'logo.svg'), 'utf8'))),
  };
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const dir = path.join(root, 'generated');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(outputs(root))) {
    fs.writeFileSync(path.join(dir, name), content);
  }
}

module.exports = { renderCss, renderTs, outputs };
