import tokensJson from './tokens.json';
import { readTokens, REQUIRED_PATHS } from './scripts/tokens.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const leaf = (root, path) => path.split('.').reduce((node, key) => node[key], root);

describe('readTokens', () => {
  it('the real tokens file has every shared value, each a 6-digit uppercase hex color', () => {
    const tokens = readTokens(tokensJson);
    const roles = ['primary', 'primaryForeground', 'destructive', 'success', 'warning'];
    for (const mode of [tokens.light, tokens.dark]) {
      expect(Object.keys(mode).sort()).toEqual([...roles].sort());
      for (const value of Object.values(mode)) expect(value).toMatch(/^#[0-9A-F]{6}$/);
    }
    for (const mark of [tokens.mark.light, tokens.mark.dark]) {
      expect(Object.keys(mark).sort()).toEqual(['accent', 'stone']);
      for (const value of Object.values(mark)) expect(value).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('the real font is its stack’s first family, with a generic fallback last', () => {
    const { font } = readTokens(tokensJson);
    expect(font.family).toBe(font.stack[0]);
    expect(font.stack.at(-1)).toBe('sans-serif');
  });

  it('reads the values from where tokens.json puts them', () => {
    const json = clone(tokensJson);
    leaf(json, 'color.brand.dark.primary-foreground').$value = '#123456';
    leaf(json, 'color.signal.light.warning').$value = '#ABCDEF';
    leaf(json, 'font.sans').$value = ['Inter', 'sans-serif'];
    leaf(json, 'color.mark.dark.accent').$value = '#FEDCBA';
    const tokens = readTokens(json);
    expect(tokens.mark.dark.accent).toBe('#FEDCBA');
    expect(tokens.dark.primaryForeground).toBe('#123456');
    expect(tokens.light.warning).toBe('#ABCDEF');
    expect(tokens.font).toEqual({ family: 'Inter', stack: ['Inter', 'sans-serif'] });
  });

  it('lists every token path it requires', () => {
    expect(REQUIRED_PATHS).toEqual([
      'color.brand.light.primary',
      'color.brand.light.primary-foreground',
      'color.brand.dark.primary',
      'color.brand.dark.primary-foreground',
      'color.signal.light.destructive',
      'color.signal.light.success',
      'color.signal.light.warning',
      'color.signal.dark.destructive',
      'color.signal.dark.success',
      'color.signal.dark.warning',
      'color.mark.light.stone',
      'color.mark.light.accent',
      'color.mark.dark.stone',
      'color.mark.dark.accent',
      'font.sans',
    ]);
  });

  it('a token without $type is refused', () => {
    const broken = clone(tokensJson);
    delete leaf(broken, 'color.brand.light.primary').$type;
    expect(() => readTokens(broken)).toThrow('color.brand.light.primary');
  });

  it('a token without $value is refused', () => {
    const broken = clone(tokensJson);
    delete leaf(broken, 'font.sans').$value;
    expect(() => readTokens(broken)).toThrow('font.sans');
  });

  it('a missing required token is refused', () => {
    const broken = clone(tokensJson);
    delete broken.color.signal.dark.warning;
    expect(() => readTokens(broken)).toThrow('color.signal.dark.warning');
  });

  it('a lowercase color is refused', () => {
    const broken = clone(tokensJson);
    leaf(broken, 'color.signal.light.success').$value = '#04a8bd';
    expect(() => readTokens(broken)).toThrow('color.signal.light.success');
  });

  it('a short color is refused', () => {
    const broken = clone(tokensJson);
    leaf(broken, 'color.brand.dark.primary').$value = '#EEE';
    expect(() => readTokens(broken)).toThrow('color.brand.dark.primary');
  });
});
