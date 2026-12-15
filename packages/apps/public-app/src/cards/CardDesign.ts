import type { CSSProperties } from 'react';
import type { CardData } from './useCardData';
import { socialsVars, textPlateVars } from './parts/backdrop';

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

export type LayoutId = 'poster' | 'board' | 'collage' | 'dossier' | 'links';
export const BLOCK_KINDS = ['links', 'moments', 'posts'] as const;
export const PRESENTATIONS = ['bare', 'boxed', 'row', 'button'] as const;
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
export const BACKDROP_KINDS = ['gradient', 'photo'] as const;
export const GRADIENT_DIRECTIONS = ['down', 'diagonal', 'across', 'glow'] as const;
export const PHOTO_SOURCES = ['photo', 'header'] as const;
export const PHOTO_DIMS = ['light', 'medium', 'strong'] as const;
export const PATTERN_STRENGTHS = ['subtle', 'medium', 'bold'] as const;
export type Backdrop =
  | {
      kind: 'gradient';
      from: string;
      to: string;
      direction: (typeof GRADIENT_DIRECTIONS)[number];
    }
  | {
      kind: 'photo';
      source: (typeof PHOTO_SOURCES)[number];
      dim: (typeof PHOTO_DIMS)[number];
    };
export type BlockKind = (typeof BLOCK_KINDS)[number];
export type Presentation = (typeof PRESENTATIONS)[number];
export type SocialsVariant = (typeof SOCIALS)[number];

export const PORTRAIT_SIZES = ['small', 'medium', 'large'] as const;
export type PortraitSize = (typeof PORTRAIT_SIZES)[number];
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
  patternStrength?: (typeof PATTERN_STRENGTHS)[number];
  backdrop?: Backdrop;
};

export type LayoutProps = { design: CardDesign; data: CardData };

export const cardVars = (design: CardDesign) => {
  const { palette, type } = design;
  return {
    ...socialsVars(design),
    ...textPlateVars(design),
    '--card-ground': palette.ground,
    '--card-ink': palette.ink,
    '--card-muted': palette.muted,
    '--card-accent': palette.accent,
    '--card-surface': palette.surface,
    '--card-surface-ink': palette.surfaceInk,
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

// The one keyboard focus ring every card link and button draws
export const CARD_FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--card-accent)]';
