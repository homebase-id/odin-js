import type { CSSProperties } from 'react';
import type { CardData } from './useCardData';
import { outlineNeedsPlate, socialsVars, textPlateVars } from './parts/backdrop';
import type { Wallpaper } from './wallpapers';
import { contrastOf, isDark, mix, onAccent, parseColour, toHex, type Rgb } from './colour';

export type FontId =
  | 'montserrat'
  | 'montserrat-alt'
  | 'newsreader'
  | 'caveat'
  | 'archivo-black'
  | 'space-mono';

// The Arabic faces only cover Arabic (unicode-range), so they sit behind the face they stand in for:
// a plain sans for the sans, a pen-written ruqaa for the hand, a squared kufi for the mono
export const FONT_STACKS: Record<FontId, string> = {
  montserrat:
    "'Montserrat', 'IBM Plex Sans Arabic', 'Avenir Next', 'Segoe UI', system-ui, sans-serif",
  'montserrat-alt':
    "'Montserrat Alternates', 'IBM Plex Sans Arabic', 'Avenir Next', 'Segoe UI', system-ui, sans-serif",
  newsreader: "'Newsreader', 'Iowan Old Style', Georgia, serif",
  caveat: "'Caveat', 'Aref Ruqaa', 'Bradley Hand', 'Segoe Script', cursive",
  'archivo-black': "'Archivo Black', 'Helvetica Neue', Impact, system-ui, sans-serif",
  'space-mono': "'Space Mono', 'Reem Kufi', ui-monospace, 'SF Mono', Menlo, monospace",
};

export type LayoutId =
  | 'poster'
  | 'board'
  | 'collage'
  | 'dossier'
  | 'links'
  | 'bento'
  | 'cover'
  | 'pass'
  | 'tabs'
  | 'spine'
  | 'mono';
export const BLOCK_KINDS = ['links', 'moments', 'posts'] as const;
export const PRESENTATIONS = ['bare', 'boxed', 'row', 'button', 'label'] as const;
export const BUTTON_FILLS = ['solid', 'glass', 'outline'] as const;
export const BUTTON_CORNERS = ['square', 'slight', 'rounded', 'pill'] as const;
export const BUTTON_SHADOWS = ['none', 'soft', 'strong', 'hard'] as const;
export const SOCIALS = ['glyphs', 'bar', 'wordmark', 'handles'] as const;
export const SHAPES = ['circle', 'square', 'rounded', 'ellipse'] as const;
// Drawn at full strength in a shade of the ground, not faintly in the accent
export const STATEMENT_PATTERNS = ['soft-dots', 'halftone-camo', 'bold-blobs'] as const;
export const BACKGROUNDS = [
  'none',
  ...STATEMENT_PATTERNS,
  'circles',
  'blobs',
  'dots',
  'waves',
  'lines',
  'rings',
  'grid',
  'checker',
  'zigzag',
  'confetti',
  'contours',
  'halftone',
  'sparkles',
] as const;
export type BackgroundId = (typeof BACKGROUNDS)[number];
export const isStatement = (id?: BackgroundId) =>
  (STATEMENT_PATTERNS as readonly string[]).includes(id ?? '');
export const BACKDROP_KINDS = ['gradient', 'photo', 'wallpaper'] as const;
export const GRADIENT_DIRECTIONS = ['down', 'diagonal', 'across', 'glow'] as const;
export const PHOTO_SOURCES = ['photo', 'header', 'own'] as const;
export const PHOTO_DIMS = ['light', 'medium', 'strong'] as const;
export const PATTERN_STRENGTHS = ['subtle', 'medium', 'bold'] as const;
export type Backdrop =
  | {
      kind: 'gradient';
      from: string;
      to: string;
      direction: (typeof GRADIENT_DIRECTIONS)[number];
      stops?: string[];
      noise?: true;
      animate?: true;
    }
  | {
      kind: 'photo';
      source: (typeof PHOTO_SOURCES)[number];
      dim: (typeof PHOTO_DIMS)[number];
    }
  | {
      kind: 'wallpaper';
      wallpaper: Wallpaper;
      dim: (typeof PHOTO_DIMS)[number];
    };
export type BlockKind = (typeof BLOCK_KINDS)[number];
export type Presentation = (typeof PRESENTATIONS)[number];
export type SocialsVariant = (typeof SOCIALS)[number];
export type CardButtons = {
  fill?: (typeof BUTTON_FILLS)[number];
  corners?: (typeof BUTTON_CORNERS)[number];
  shadow?: (typeof BUTTON_SHADOWS)[number];
  colour?: string;
  textColour?: string;
};

export const PORTRAIT_SIZES = ['small', 'medium', 'large'] as const;
export type PortraitSize = (typeof PORTRAIT_SIZES)[number];
export const HEADER_LAYOUTS = ['classic', 'hero', 'banner'] as const;
export const HEADER_SOURCES = ['photo', 'header', 'own', 'none'] as const;
// The designs whose header can be a hero or a banner; the others draw their own header whatever is set
export const HEADER_DESIGNS: readonly LayoutId[] = ['links', 'board'];
// The designs built round a banner of their own: the header's source picks its image, its layout is theirs
export const BANNER_DESIGNS: readonly LayoutId[] = [
  'bento',
  'cover',
  'pass',
  'tabs',
  'spine',
  'mono',
];
// The designs with no buttons: their buttons are kept but set nothing
export const BUTTONLESS_DESIGNS: readonly LayoutId[] = ['cover', 'pass', 'tabs', 'spine', 'mono'];
export type CardHeader = {
  layout: Exclude<(typeof HEADER_LAYOUTS)[number], 'classic'>;
  source: (typeof HEADER_SOURCES)[number];
};
const ZOOM: Record<PortraitSize, number> = { small: 0.8, medium: 1, large: 1.25 };
export const portraitZoom = (size?: PortraitSize) => ZOOM[size ?? 'medium'];

export type Portrait = {
  size?: PortraitSize;
  source: 'photo' | 'header';
  shape: (typeof SHAPES)[number];
  ring?: number;
  shadow?: 'soft' | 'hard';
  tilt?: number;
  tape?: boolean;
  mono?: boolean;
};

export type CardDesign = {
  version: 1;
  layout: LayoutId;
  palette: {
    ground: string;
    ink: string;
    muted: string;
    accent: string;
    surface: string;
    surfaceInk: string;
  };
  ground: { photo: boolean; scrim?: number; art?: 'circles' | 'speckle' };
  type: {
    display: FontId;
    displayCase: 'none' | 'upper' | 'italic-2nd-line';
    text: FontId;
    label: FontId;
  };
  portraits: Portrait[];
  blocks: { kind: BlockKind; presentation: Presentation }[];
  socials: SocialsVariant;
  background?: BackgroundId;
  buttons?: CardButtons;
  patternStrength?: number;
  patternColour?: string;
  backdrop?: Backdrop;
  header?: CardHeader;
};

export type LayoutProps = { design: CardDesign; data: CardData };

const SOLID = {
  '--card-button-bg': 'var(--card-surface)',
  '--card-button-ink': 'var(--card-surface-ink)',
};
// Glass and outline sit on the ground, so they take its ink; outline is see-through, so the backdrop shows
// (a pattern gets a plate when it would hurt the label: outlineNeedsPlate)
const OUTLINE = {
  '--card-button-bg': 'transparent',
  '--card-button-ink': 'var(--card-ink)',
  '--card-button-ring': 'inset 0 0 0 1.5px var(--card-ink)',
  '--card-button-hover': 'color-mix(in srgb, var(--card-ink) 8%, transparent)',
  '--card-button-edge': 'var(--card-ink)',
};
// Frosted white reads on any ground; a light ground needs more of it to show. On a dark one it is mostly
// ground, so light ink keeps AA over a bold pattern or a photo behind
const GLASS_LIGHT = {
  '--card-button-bg': 'rgba(255,255,255,0.55)',
  '--card-button-ink': 'var(--card-ink)',
  '--card-button-ring': 'inset 0 0 0 1px color-mix(in srgb, var(--card-ink) 12%, transparent)',
  '--card-button-hover': 'rgba(255,255,255,0.75)',
  '--card-button-blur': 'blur(12px)',
  '--card-button-edge': 'var(--card-ink)',
};
const GLASS_DARK = {
  ...GLASS_LIGHT,
  '--card-button-bg': 'color-mix(in srgb, var(--card-ground) 60%, rgba(255,255,255,0.3))',
  '--card-button-ring': 'inset 0 0 0 1px rgba(255,255,255,0.22)',
  '--card-button-hover': 'color-mix(in srgb, var(--card-ground) 50%, rgba(255,255,255,0.4))',
};
const OUTLINE_PLATE = 'color-mix(in srgb, var(--card-ground) 78%, transparent)';
const fillVars = (fill: NonNullable<CardButtons['fill']>, design: CardDesign) => {
  if (fill === 'glass')
    return isDark(parseColour(design.palette.ground).slice(0, 3) as Rgb) ? GLASS_DARK : GLASS_LIGHT;
  if (fill === 'solid') return SOLID;
  return outlineNeedsPlate(design)
    ? {
        ...OUTLINE,
        '--card-button-bg': OUTLINE_PLATE,
        '--card-button-hover': `color-mix(in srgb, var(--card-ink) 8%, ${OUTLINE_PLATE})`,
      }
    : OUTLINE;
};

export const CORNER_RADII: Record<NonNullable<CardButtons['corners']>, string> = {
  square: '0px',
  slight: '8px',
  rounded: '16px',
  pill: '9999px',
};
// hard is a solid offset in a colour that differs from the button's own fill
export const SHADOWS: Record<NonNullable<CardButtons['shadow']>, string> = {
  none: '0 0 #0000',
  soft: '0 1px 2px rgba(0,0,0,0.06), 0 3px 10px rgba(0,0,0,0.10)',
  strong: '0 2px 6px rgba(0,0,0,0.14), 0 12px 28px -6px rgba(0,0,0,0.38)',
  hard: '4px 4px 0 0 var(--card-button-edge, var(--card-surface-ink))',
};

const readableOn = (colour: string) =>
  contrastOf(colour, '#000000') > contrastOf(colour, '#FFFFFF') ? '#000000' : '#FFFFFF';

// The owner's own colours win over every fill and backdrop; glass keeps its frost, tinted with the colour
const colourVars = ({ fill, colour, textColour }: CardButtons, ground: string) => {
  const vars: Record<string, string> = {};
  const behind =
    colour && fill === 'glass'
      ? toHex(
          mix(parseColour(ground).slice(0, 3) as Rgb, parseColour(colour).slice(0, 3) as Rgb, 0.55)
        )
      : colour;
  const ink = textColour ?? (fill === 'outline' || !behind ? colour : readableOn(behind));
  if (!ink) return vars;
  vars['--card-button-ink'] = ink;
  vars['--card-button-muted'] = `color-mix(in srgb, ${ink} 70%, transparent)`;
  if (!colour) return vars;
  if (fill === 'outline') {
    vars['--card-button-ring'] = `inset 0 0 0 1.5px ${colour}`;
    vars['--card-button-edge'] = colour;
  } else if (fill === 'glass') {
    vars['--card-button-bg'] = `color-mix(in srgb, ${colour} 55%, transparent)`;
    vars['--card-button-hover'] = `color-mix(in srgb, ${colour} 75%, transparent)`;
  } else {
    vars['--card-button-bg'] = colour;
    vars['--card-button-hover'] = `color-mix(in srgb, currentColor 6%, ${colour})`;
    vars['--card-button-edge'] = ink;
  }
  return vars;
};

// Only the chosen parts are set: every button falls back to its own look for the rest
const buttonVars = (design: CardDesign) => {
  if (BUTTONLESS_DESIGNS.includes(design.layout)) return {};
  const buttons = design.buttons ?? {};
  const { fill, corners, shadow } = buttons;
  return {
    ...(fill ? fillVars(fill, design) : {}),
    ...colourVars(buttons, design.palette.ground),
    ...(corners ? { '--card-button-radius': CORNER_RADII[corners] } : {}),
    ...(shadow ? { '--card-button-shadow': SHADOWS[shadow] } : {}),
  };
};

export const cardVars = (design: CardDesign) => {
  const { palette, type } = design;
  return {
    ...socialsVars(design),
    ...buttonVars(design),
    ...textPlateVars(design),
    '--card-ground': palette.ground,
    '--card-ink': palette.ink,
    '--card-muted': palette.muted,
    '--card-accent': palette.accent,
    '--card-surface': palette.surface,
    '--card-surface-ink': palette.surfaceInk,
    '--card-on-accent': onAccent(palette),
    '--card-display': FONT_STACKS[type.display],
    '--card-text': FONT_STACKS[type.text],
    '--card-label': FONT_STACKS[type.label],
    backgroundColor: palette.ground,
    color: palette.ink,
    fontFamily: FONT_STACKS[type.text],
  } as CSSProperties;
};

// Hugs each line of a text block; transparent and unpadded unless textPlateVars turns it on
export const CARD_TEXT_PLATE =
  'rounded-md bg-[color:var(--card-text-plate,transparent)] px-[var(--card-text-pad,0px)] py-[calc(var(--card-text-pad,0px)/3)] [-webkit-box-decoration-break:clone] [box-decoration-break:clone]';

// Points the ground roles the shared parts read at the surface, for a layout's surface panel
export const ON_SURFACE =
  '[--card-ink:var(--card-surface-ink)] [--card-muted:color-mix(in_srgb,var(--card-surface-ink)_72%,var(--card-surface))] [--card-socials:var(--card-surface-ink)] [--card-socials-plate:var(--card-surface-ink)] [--card-socials-backing:transparent] [--card-text-plate:transparent] [--card-text-pad:0px]';

// The one keyboard focus ring every card link and button draws
export const CARD_FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--card-accent)]';
