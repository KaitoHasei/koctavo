
const REQUIRED_PATHS = [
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
];

const HEX = /^#[0-9A-F]{6}$/;

function tokenAt(json, path) {
  const token = path.split('.').reduce((node, key) => (node == null ? undefined : node[key]), json);
  if (token == null) throw new Error(`tokens.json: missing token ${path}`);
  if (!('$type' in token)) throw new Error(`tokens.json: ${path} has no $type`);
  if (!('$value' in token)) throw new Error(`tokens.json: ${path} has no $value`);
  return token;
}

function color(json, path) {
  const value = tokenAt(json, path).$value;
  if (typeof value !== 'string' || !HEX.test(value)) {
    throw new Error(`tokens.json: ${path} must be a 6-digit uppercase hex color, got ${value}`);
  }
  return value;
}

function mode(json, name) {
  return {
    primary: color(json, `color.brand.${name}.primary`),
    primaryForeground: color(json, `color.brand.${name}.primary-foreground`),
    destructive: color(json, `color.signal.${name}.destructive`),
    success: color(json, `color.signal.${name}.success`),
    warning: color(json, `color.signal.${name}.warning`),
  };
}

function markColors(json, name) {
  return {
    stone: color(json, `color.mark.${name}.stone`),
    accent: color(json, `color.mark.${name}.accent`),
  };
}

function readTokens(json) {
  for (const path of REQUIRED_PATHS) tokenAt(json, path);
  const stack = tokenAt(json, 'font.sans').$value;
  if (!Array.isArray(stack) || stack.length === 0 || !stack.every((f) => typeof f === 'string')) {
    throw new Error('tokens.json: font.sans must be a non-empty list of family names');
  }
  return {
    light: mode(json, 'light'),
    dark: mode(json, 'dark'),
    mark: { light: markColors(json, 'light'), dark: markColors(json, 'dark') },
    font: { family: stack[0], stack: [...stack] },
  };
}

module.exports = { readTokens, REQUIRED_PATHS };
