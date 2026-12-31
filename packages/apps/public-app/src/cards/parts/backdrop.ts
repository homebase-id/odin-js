import { isStatement, type CardDesign, type PATTERN_STRENGTHS } from '../CardDesign';
import type { Wallpaper } from '../wallpapers';
import { contrast, contrastOf, flatten, mix, parseColour, type Rgb } from '../colour';

const MAX_OPACITY = 0.06;
// What each named strength is on the 0..1 scale; a card saved with a name draws as it did
export const PATTERN_STRENGTH_VALUES: Record<(typeof PATTERN_STRENGTHS)[number], number> = {
  subtle: 0.3,
  medium: 0.6,
  bold: 1,
};
const { subtle: SUBTLE, medium: MEDIUM, bold: BOLD } = PATTERN_STRENGTH_VALUES;
// Subtle keeps text at AA over the pattern; stronger trades some of that for line art the owner asked for
const MEDIUM_OPACITY = 0.16;
const BOLD_OPACITY = 0.4;
const AA = 4.5;

// Strongest pattern opacity under which ink and muted text keep AA over it (when they pass AA bare).
const patternOpacity = (design: CardDesign) => {
  const { palette } = design;
  const ground = parseColour(palette.ground).slice(0, 3) as Rgb;
  const marks = patternColour(design);
  const text = [palette.ink, palette.muted].filter(
    (t) => contrast(flatten(t, ground), ground) >= AA
  );
  const passes = (op: number) => {
    const under = mix(ground, marks, op);
    return text.every((t) => contrast(flatten(t, under), under) >= AA);
  };
  let op = MAX_OPACITY;
  while (op > 0 && !passes(op)) op = Math.round((op - 0.0005) * 10000) / 10000;
  return Math.max(op, 0);
};

const SHADE = 0.3;
// A statement pattern's second tone: the ground darkened, or on a dark ground lightened. Mirrored in chat-kmp.
export const statementShade = (ground: string): Rgb => {
  const g = parseColour(ground).slice(0, 3) as Rgb;
  const light = contrastOf(ground, '#000000') > contrastOf(ground, '#FFFFFF');
  return mix(g, light ? [0, 0, 0] : [255, 255, 255], SHADE);
};

export const patternColour = (design: CardDesign): Rgb => {
  if (design.patternColour) return parseColour(design.patternColour).slice(0, 3) as Rgb;
  const ground = parseColour(design.palette.ground).slice(0, 3) as Rgb;
  return isStatement(design.background)
    ? statementShade(design.palette.ground)
    : flatten(design.palette.accent, ground);
};

const drawnPattern = (design: CardDesign) =>
  mix(
    parseColour(design.palette.ground).slice(0, 3) as Rgb,
    patternColour(design),
    opacityOf(design)
  );

const between = (from: number, to: number, at: number, start: number, end: number) =>
  Math.round((from + ((to - from) * (at - start)) / (end - start)) * 10000) / 10000;

const lineOpacity = (design: CardDesign, strength: number) => {
  if (strength >= MEDIUM) return between(MEDIUM_OPACITY, BOLD_OPACITY, strength, MEDIUM, BOLD);
  const readable = patternOpacity(design);
  return strength >= SUBTLE
    ? between(readable, MEDIUM_OPACITY, strength, SUBTLE, MEDIUM)
    : between(0, readable, strength, 0, SUBTLE);
};

// A statement pattern is whole at bold, its default; less tones it down for the owner who wants less
export const opacityOf = (design: CardDesign) =>
  isStatement(design.background)
    ? (design.patternStrength ?? BOLD)
    : lineOpacity(design, design.patternStrength ?? SUBTLE);

// Line art stronger than subtle clears the header; a statement pattern runs under it, the text plated if need be
export const fadesBehindHeader = (design: CardDesign) =>
  !isStatement(design.background) && (design.patternStrength ?? SUBTLE) > SUBTLE;

// A statement pattern is drawn whole; ink that can't read on its shade gets a ground plate behind each text block
const STATEMENT_PLATE = 'color-mix(in srgb, var(--card-ground) 75%, transparent)';
// The shade as drawn: toned down, it sits between the ground and statementShade
const onShade = (design: CardDesign, colour: string, min: number) => {
  const shade = drawnPattern(design);
  return contrast(flatten(colour, shade), shade) >= min;
};
export const textPlateVars = (design: CardDesign): Record<string, string> =>
  isStatement(design.background) && !onShade(design, design.palette.ink, AA)
    ? { '--card-text-plate': STATEMENT_PLATE, '--card-text-pad': '6px' }
    : {};

// The gradient directions but glow, which is radial
export const LINEAR = { down: 'to bottom', diagonal: '135deg', across: 'to right' };

export const DIM = { light: 0.25, medium: 0.45, strong: 0.65 };

export type Dim = keyof typeof DIM;
const DIMS = Object.keys(DIM) as Dim[];
// A dark wallpaper is dimmed with black under white text, a light one washed with white under near-black text
export const VEIL: Record<Wallpaper['tone'], Rgb> = { dark: [0, 0, 0], light: [255, 255, 255] };
export const WALLPAPER_TEXT = {
  dark: { ink: '#FFFFFF', muted: 'rgba(255,255,255,0.8)' },
  light: { ink: '#141414', muted: 'rgba(20,20,20,0.8)' },
};

export const veiled = (wallpaper: Wallpaper, dim: Dim, colour: string): Rgb =>
  mix(flatten(colour, [0, 0, 0]), VEIL[wallpaper.tone], DIM[dim]);

// Ink and muted keep AA on the wallpaper's worst block
const readsAt = (wallpaper: Wallpaper, dim: Dim) => {
  const under = veiled(wallpaper, dim, wallpaper.extreme);
  const { ink, muted } = WALLPAPER_TEXT[wallpaper.tone];
  return [ink, muted].every((text) => contrast(flatten(text, under), under) >= AA);
};

export const readableDims = (wallpaper: Wallpaper): Dim[] =>
  DIMS.filter((dim) => readsAt(wallpaper, dim));

// A dim too light to read is drawn as the next one that does; strong reads on every wallpaper
export const shownDim = (wallpaper: Wallpaper, dim: Dim): Dim =>
  DIMS.slice(DIMS.indexOf(dim)).find((d) => readsAt(wallpaper, d)) ?? 'strong';
const SOCIALS_PLATE = 0.14;

// What socials can sit on: the ground and its pattern, every gradient stop, the dimmed photo, black to white,
// or the veiled wallpaper, from its veil to its worst block
const behind = (design: CardDesign): Rgb[] => {
  const ground = parseColour(design.palette.ground).slice(0, 3) as Rgb;
  const { backdrop } = design;
  if (backdrop?.kind === 'gradient')
    return (backdrop.stops ?? [backdrop.from, backdrop.to]).map((c) => flatten(c, ground));
  if (backdrop?.kind === 'photo') {
    const lit = 255 * (1 - DIM[backdrop.dim]);
    return [
      [0, 0, 0],
      [lit, lit, lit],
    ];
  }
  if (backdrop?.kind === 'wallpaper') {
    const { wallpaper, dim } = backdrop;
    return [veiled(wallpaper, dim, wallpaper.extreme), VEIL[wallpaper.tone]];
  }
  if (!design.background || design.background === 'none') return [ground];
  return [ground, drawnPattern(design)];
};

// Social icons keep 3:1 on all of it, their tinted plate included: in the accent when it does, otherwise in ink
// on a plate that darkens or lightens away from the ink
export const socialsVars = (design: CardDesign): Record<string, string> => {
  const { accent, ink } = design.palette;
  const grounds = behind(design);
  const reads = grounds.every((bg) => {
    const fg = flatten(accent, bg);
    return contrast(fg, mix(bg, fg, SOCIALS_PLATE)) >= 3;
  });
  if (reads) return { '--card-socials': accent, '--card-socials-plate': accent };
  const plate = contrastOf(ink, '#000000') > contrastOf(ink, '#FFFFFF') ? '#000000' : '#FFFFFF';
  const backing = isStatement(design.background) && !onShade(design, ink, 3);
  return {
    '--card-socials': ink,
    '--card-socials-plate': plate,
    ...(backing ? { '--card-socials-backing': STATEMENT_PLATE } : {}),
  };
};

// Outline is see-through. Over a gradient, photo or wallpaper ink reads as it does for the rest of the card (the
// veil and shownDim keep a wallpaper at AA); only a pattern runs through the label, so a bold one, or any one under
// which ink or muted drops below AA, gets a translucent ground plate
export const outlineNeedsPlate = (design: CardDesign) => {
  if (design.backdrop || !design.background || design.background === 'none') return false;
  if ((design.patternStrength ?? SUBTLE) > MEDIUM) return true;
  const ground = parseColour(design.palette.ground).slice(0, 3) as Rgb;
  const under = mix(ground, patternColour(design), opacityOf(design));
  // Like patternOpacity, only text that reads on the bare ground is the pattern's to keep
  return [design.palette.ink, design.palette.muted].some(
    (text) =>
      contrast(flatten(text, ground), ground) >= AA && contrast(flatten(text, under), under) < AA
  );
};
