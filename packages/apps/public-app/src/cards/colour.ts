export type Rgb = [number, number, number];

export const parseColour = (c: string): [number, number, number, number] => {
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255, 1];
  }
  const fn = /^rgba?\(([^)]+)\)$/.exec(c);
  if (!fn) return [0, 0, 0, 1];
  const [r, g, b, a = '1'] = fn[1].split(',').map((v) => v.trim());
  return [+r, +g, +b, +a];
};

export const isDark = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;

export const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v * (1 - t) + b[i] * t) as Rgb;

export const toHex = (c: Rgb) =>
  '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0').toUpperCase()).join('');

export const flatten = (c: string, base: Rgb): Rgb => {
  const [r, g, b, a] = parseColour(c);
  return mix(base, [r, g, b], a);
};

const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

export const contrastOf = (a: string, b: string) =>
  contrast(flatten(a, [0, 0, 0]), flatten(b, [0, 0, 0]));

const strongest = (colours: string[], against: string) =>
  colours.reduce((best, c) => (contrastOf(c, against) > contrastOf(best, against) ? c : best));
// Text on the accent: the ground or the ink when one keeps AA on it, else black or white
export const onAccent = ({
  accent,
  ground,
  ink,
}: {
  accent: string;
  ground: string;
  ink: string;
}) => {
  const themed = strongest([ground, ink], accent);
  return contrastOf(themed, accent) >= 4.5 ? themed : strongest(['#FFFFFF', '#000000'], accent);
};

export const toHsl = (c: Rgb): [number, number, number] => {
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};

const fromHsl = ([h, s, l]: [number, number, number]): Rgb => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
};

// c when it keeps 3:1 on the ground and on worst, else the shade of its hue nearest in lightness that does
export const readableShade = (c: string, ground: string, worst = ground) => {
  if (contrastOf(c, ground) >= 3 && contrastOf(c, worst) >= 3) return c;
  const [h, s, l] = toHsl(flatten(c, [0, 0, 0]));
  for (let i = 1; i <= 100; i++)
    for (const shade of [l + i / 100, l - i / 100]) {
      if (shade < 0 || shade > 1) continue;
      const hex = toHex(fromHsl([h, s, shade]));
      if (contrastOf(hex, ground) >= 3 && contrastOf(hex, worst) >= 3) return hex;
    }
  return undefined;
};
