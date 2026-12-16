import type { CardDesign } from '../CardDesign';
import type { CardData, CardPhoto } from '../useCardData';
import { contrastOf, type Rgb } from '../colour';

// image: the cover or the card's own photo itself; colours: a gradient of the profile photo's colours, as the
// portrait already shows the photo; plain: the theme colour, as a photo behind the card already fills the page
export type BannerFill = 'image' | 'colours' | 'plain';

// A photo backdrop whose image is missing draws nothing (BackdropLayer), so it is no photo behind
const photoBehind = (
  { ground, backdrop }: CardDesign,
  data: Pick<CardData, 'photo' | 'header' | 'own'>
) =>
  ground.photo ||
  backdrop?.kind === 'wallpaper' ||
  (backdrop?.kind === 'photo' && !!data[backdrop.source]);

export const bannerFill = (
  design: CardDesign,
  data: Pick<CardData, 'photo' | 'header' | 'own'>
): BannerFill =>
  design.header?.source !== 'photo' ? 'image' : photoBehind(design, data) ? 'plain' : 'colours';

// No text sits on the band, so it only has to stand apart: the accent when it keeps 3:1 against the ground
export const plainBand = ({ palette }: CardDesign) =>
  contrastOf(palette.accent, palette.ground) >= 3 ? palette.accent : palette.ground;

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
