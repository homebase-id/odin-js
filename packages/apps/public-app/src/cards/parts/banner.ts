import type { CardDesign } from '../CardDesign';
import type { CardPhoto } from '../useCardData';

// image: the home page cover itself; colours: a gradient of the profile photo's colours, as the portrait already
// shows the photo; plain: the theme colour, as a photo behind the card already fills the page
export type BannerFill = 'image' | 'colours' | 'plain';

export const photoBehind = (design: CardDesign) => design.ground.photo;

export const bannerFill = (design: CardDesign): BannerFill =>
  design.header?.source === 'header' ? 'image' : photoBehind(design) ? 'plain' : 'colours';

type Rgb = [number, number, number];

const rgbOf = (colour: string): Rgb => {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const fn = /^rgba?\(([^)]+)\)$/.exec(colour);
  return fn ? (fn[1].split(',').slice(0, 3).map(Number) as Rgb) : [0, 0, 0];
};

const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(rgbOf(a)), luminance(rgbOf(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// No text sits on the band, so it only has to stand apart: the accent when it keeps 3:1 against the ground
export const plainBand = ({ palette }: CardDesign) =>
  contrast(palette.accent, palette.ground) >= 3 ? palette.accent : palette.ground;

// The thumbnail the page already holds is enough to read colours from
export const colourSource = (image: CardPhoto) =>
  'src' in image
    ? image.src
    : image.previewThumbnail
      ? `data:${image.previewThumbnail.contentType};base64,${image.previewThumbnail.content}`
      : undefined;

const DISTINCT = 60;

// Up to three colours, most common first, from RGBA pixels: 3 bits a channel, near-transparent pixels skipped,
// and each colour kept only when it is far enough from the ones before it
export const dominantColours = (pixels: Uint8ClampedArray, max = 3): string[] => {
  const buckets = new Map<number, { count: number; sum: Rgb }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const key = ((pixels[i] >> 5) << 6) | ((pixels[i + 1] >> 5) << 3) | (pixels[i + 2] >> 5);
    const bucket = buckets.get(key) ?? { count: 0, sum: [0, 0, 0] };
    bucket.count++;
    for (let c = 0; c < 3; c++) bucket.sum[c] += pixels[i + c];
    buckets.set(key, bucket);
  }
  const picked: Rgb[] = [];
  for (const { count, sum } of [...buckets.values()].sort((a, b) => b.count - a.count)) {
    const colour = sum.map((v) => Math.round(v / count)) as Rgb;
    if (picked.every((p) => Math.hypot(...p.map((v, i) => v - colour[i])) >= DISTINCT))
      picked.push(colour);
    if (picked.length === max) break;
  }
  return picked.map((c) => `rgb(${c.join(',')})`);
};

export const bandGradient = (colours: string[]) =>
  colours.length > 1 ? `linear-gradient(120deg, ${colours.join(', ')})` : colours[0];
