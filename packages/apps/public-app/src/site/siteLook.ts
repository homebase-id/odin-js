import type { CSSProperties } from 'react';
import { CORNER_RADII, FONT_STACKS, SHADOWS, type FontId } from '../cards/CardDesign';
import { DIM, LINEAR, shownDim, VEIL, WALLPAPER_TEXT } from '../cards/parts/backdrop';
import { parseColour } from '../cards/colour';
import { WALLPAPERS } from '../cards/wallpapers';
import type {
  Align,
  Background,
  Color,
  ContainerBlock,
  SiteStyle,
  Size,
  Space,
} from './siteFormat';

// Colours are the site's tokens, set again by every background, so a block never needs to know what it stands on

// The tokens the blocks and today's components read
const TOKENS = [
  'page-background',
  'background',
  'foreground',
  'muted-foreground',
  'primary',
  'primary-contrast',
  'secondary',
  'secondary-contrast',
  'outline',
  'outline-variant',
  'surface-container-lowest',
  'surface-container-low',
  'surface-container-high',
  'surface-container-highest',
];
const triple = (hex: string) => parseColour(hex).slice(0, 3).join(' ');
const site = (token: string) => `var(--site-${token})`;
const vars = (entries: Record<string, string>) =>
  Object.fromEntries(Object.entries(entries).map(([k, v]) => [`--color-${k}`, v]));

const SITE_TOKENS = vars(Object.fromEntries(TOKENS.map((token) => [token, site(token)])));

// One ground and one ink, for the grounds the site's own pairs don't cover. Buttons turn into ink on ground.
const inkOn = (ink: string, ground: string) =>
  vars({
    'page-background': ground,
    background: ground,
    foreground: ink,
    'muted-foreground': `${ink} / 0.82`,
    primary: ink,
    'primary-contrast': ground,
    secondary: `${ink} / 0.14`,
    'secondary-contrast': ink,
    outline: `${ink} / 0.5`,
    'outline-variant': `${ink} / 0.28`,
    'surface-container-lowest': ground,
    'surface-container-low': `${ink} / 0.08`,
    'surface-container-high': `${ink} / 0.14`,
    'surface-container-highest': `${ink} / 0.18`,
  });

const GROUND: Record<Color, string> = {
  page: 'page-background',
  surface: 'background',
  soft: 'secondary',
  primary: 'primary',
  contrast: 'foreground',
};
const TOKENS_ON: Record<Color, Record<string, string>> = {
  page: SITE_TOKENS,
  surface: SITE_TOKENS,
  soft: {
    ...SITE_TOKENS,
    ...vars({
      foreground: site('secondary-contrast'),
      'muted-foreground': `${site('secondary-contrast')} / 0.8`,
      'outline-variant': `${site('secondary-contrast')} / 0.18`,
    }),
  },
  primary: inkOn(site('primary-contrast'), site('primary')),
  contrast: inkOn(site('background'), site('foreground')),
};
const WHITE = triple(WALLPAPER_TEXT.dark.ink);
const NEAR_BLACK = triple(WALLPAPER_TEXT.light.ink);

// Turns the hue and keeps the lightness, so text reads as well at the end as at the start
const gradientOf = (color: Color, direction: 'down' | 'diagonal' | 'across' | 'glow') => {
  const from = `rgb(${site(GROUND[color])})`;
  const to = `oklch(from ${from} l calc(c * 1.15 + 0.012) calc(h + 48))`;
  return direction === 'glow'
    ? `radial-gradient(110% 90% at 50% 0%, ${to}, ${from})`
    : `linear-gradient(${LINEAR[direction]}, ${from}, ${to})`;
};

type Ground = {
  style: CSSProperties;
  picture?: { name: string; veil?: string; dim?: keyof typeof DIM };
};

/** The colours of a container. A picture nobody has is drawn as a gradient of the main colour. */
export const groundOf = (
  background: Background,
  holdsBlocks: boolean,
  hasPicture: (name: string) => boolean
): Ground => {
  const on = (color: Color, extra?: CSSProperties): Ground => ({
    style: {
      ...TOKENS_ON[color],
      backgroundColor: `rgb(${site(GROUND[color])})`,
      color: 'rgb(var(--color-foreground))',
      ...extra,
    } as CSSProperties,
  });
  if ('picture' in background) {
    if (!hasPicture(background.picture))
      return on('primary', { backgroundImage: gradientOf('primary', 'diagonal') });
    const wallpaper = WALLPAPERS.find((w) => w.id === background.picture);
    const wanted = background.dim ?? (holdsBlocks ? 'medium' : undefined);
    const dim = wanted && (wallpaper ? shownDim(wallpaper, wanted) : wanted);
    const tone = wallpaper?.tone ?? 'dark';
    const [ink, ground] = tone === 'dark' ? [WHITE, NEAR_BLACK] : [NEAR_BLACK, WHITE];
    return {
      style: {
        ...inkOn(ink, ground),
        backgroundColor: `rgb(${ground})`,
        color: `rgb(${ink})`,
      } as CSSProperties,
      picture: {
        name: background.picture,
        dim,
        // A wallpaper is known, so the cards' veil is enough; the owner's own picture takes site.css's
        veil: wallpaper && dim && `rgba(${VEIL[tone].join(',')},${DIM[dim]})`,
      },
    };
  }
  if ('gradient' in background)
    return on(background.gradient, {
      backgroundImage: gradientOf(background.gradient, background.direction),
    });
  return background.color ? on(background.color) : { style: {} };
};

// Weights the self-hosted faces have, so none is drawn bold by the browser
const HEADING: Record<FontId | 'site', { weight: number; tracking: string }> = {
  site: { weight: 600, tracking: '-0.02em' },
  montserrat: { weight: 600, tracking: '-0.025em' },
  'montserrat-alt': { weight: 600, tracking: '-0.02em' },
  newsreader: { weight: 300, tracking: '-0.02em' },
  caveat: { weight: 700, tracking: '0' },
  'archivo-black': { weight: 400, tracking: '-0.03em' },
  'space-mono': { weight: 700, tracking: '-0.05em' },
};

export const siteVars = (style: SiteStyle) => {
  const heading = HEADING[style.headingFont ?? 'site'];
  return {
    ...Object.fromEntries(TOKENS.map((token) => [`--site-${token}`, `var(--color-${token})`])),
    '--site-heading-font': style.headingFont ? FONT_STACKS[style.headingFont] : 'inherit',
    '--site-heading-weight': heading.weight,
    '--site-heading-tracking': heading.tracking,
    ...(style.font ? { fontFamily: FONT_STACKS[style.font] } : {}),
  } as CSSProperties;
};

export const HEADING_CLASS =
  'text-balance font-[family-name:var(--site-heading-font)] font-[weight:var(--site-heading-weight)] tracking-[var(--site-heading-tracking)] [overflow-wrap:anywhere]';
export const HEADING_SIZES: Record<Size, string> = {
  small: 'text-xl leading-snug',
  medium: 'text-2xl leading-tight sm:text-3xl',
  large: 'text-3xl leading-[1.1] sm:text-4xl lg:text-5xl',
  huge: 'text-[2.75rem] leading-[1.02] sm:text-6xl lg:text-7xl',
  giant: 'text-[clamp(3.5rem,15vw,10rem)] leading-[0.9]',
};
export const TEXT_SIZES = {
  small: 'text-sm leading-relaxed',
  medium: 'text-base leading-relaxed',
  large: 'text-lg leading-relaxed sm:text-xl sm:leading-relaxed',
};

// The same as rowParts' GAP_REM
export const GAPS: Record<Space, string> = {
  none: 'gap-0',
  small: 'gap-3',
  medium: 'gap-6',
  large: 'gap-10 lg:gap-14',
  huge: 'gap-16 lg:gap-24',
};
// Room round the blocks of a container with an edge that shows
export const PADDING: Record<Space, string> = {
  none: '',
  small: 'p-5',
  medium: 'p-6 sm:p-8',
  large: 'p-8 sm:p-12',
  huge: 'p-8 py-14 sm:p-20',
};
// Room above and below a part of the page
export const BANDS: Record<Space, string> = {
  none: '',
  small: 'py-5',
  medium: 'py-10 lg:py-12',
  large: 'py-14 lg:py-24',
  huge: 'py-20 lg:py-36',
};
export const HEIGHTS: Record<NonNullable<ContainerBlock['height']>, string> = {
  small: 'min-h-40 sm:min-h-[min(26vw,22rem)]',
  medium: 'min-h-[min(55svh,30rem)]',
  large: 'min-h-[min(calc(100svh-12rem),46rem)]',
  screen: 'grow',
};
export const PLACES = { top: 'justify-start', middle: 'justify-center', bottom: 'justify-end' };
/** Widths of the page and of text; the page keeps 1.25rem free on each side */
export const WIDTHS = {
  text: 'max-w-2xl',
  page: 'max-w-[calc(var(--site-page)-2.5rem)]',
  full: '',
};
export const OVERLAPS = {
  small: '-mt-8 sm:-mt-12',
  half: '-mt-20 sm:-mt-28',
};
export const COLUMNS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6',
};

export const radius = (corners: keyof typeof CORNER_RADII | undefined) =>
  corners ? CORNER_RADII[corners] : undefined;
export const shadow = (name: keyof typeof SHADOWS | undefined) =>
  name ? SHADOWS[name] : undefined;

// Per breakpoint, as a box can line up otherwise once it stands beside others
type At = '' | 'md' | 'lg';
export const BOX_ALIGN: Record<At, Record<Align, string>> = {
  '': {
    start: 'items-start text-start',
    center: 'items-center text-center',
    end: 'items-end text-end',
  },
  md: {
    start: 'md:items-start md:text-start',
    center: 'md:items-center md:text-center',
    end: 'md:items-end md:text-end',
  },
  lg: {
    start: 'lg:items-start lg:text-start',
    center: 'lg:items-center lg:text-center',
    end: 'lg:items-end lg:text-end',
  },
};
export const JUSTIFY: Record<At, Record<Align, string>> = {
  '': { start: 'justify-start', center: 'justify-center', end: 'justify-end' },
  md: { start: 'md:justify-start', center: 'md:justify-center', end: 'md:justify-end' },
  lg: { start: 'lg:justify-start', center: 'lg:justify-center', end: 'lg:justify-end' },
};
// For what is narrower than its container, as a margin
export const SELF: Record<At, Record<Align, string>> = {
  '': { start: 'ms-0 me-auto', center: 'ms-auto me-auto', end: 'ms-auto me-0' },
  md: { start: 'md:ms-0 md:me-auto', center: 'md:ms-auto md:me-auto', end: 'md:ms-auto md:me-0' },
  lg: { start: 'lg:ms-0 lg:me-auto', center: 'lg:ms-auto lg:me-auto', end: 'lg:ms-auto lg:me-0' },
};
// For a row that scrolls: what is too much for it starts at its start, or it couldn't be reached
export const JUSTIFY_SAFE: Record<At, Record<Align, string>> = {
  '': { start: 'justify-start', center: 'justify-center-safe', end: 'justify-end-safe' },
  md: { start: 'md:justify-start', center: 'md:justify-center-safe', end: 'md:justify-end-safe' },
  lg: { start: 'lg:justify-start', center: 'lg:justify-center-safe', end: 'lg:justify-end-safe' },
};
// fixed: what a row that is a column on a phone wants there, whatever its boxes say
export type Lines = { phone: Align; at: At; wide: Align; fixed?: Align };
export const lines = (table: Record<At, Record<Align, string>>, { phone, at, wide }: Lines) =>
  at && phone !== wide ? `${table[''][phone]} ${table[at][wide]}` : table[''][phone];

export const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current';

const FILLS = {
  solid: 'bg-primary text-primary-contrast hover:brightness-95',
  glass:
    'bg-background/60 border border-foreground/15 text-foreground backdrop-blur-md hover:bg-background/85',
  outline: 'border-[1.5px] border-foreground/60 text-foreground hover:bg-foreground/10',
};
/** The site's buttons: buttons, links and follow */
export const buttonLook = (style: SiteStyle, outlined?: boolean, className?: string) => {
  const { fill = 'solid', corners = 'slight', shadow: lift } = style.buttons ?? {};
  return {
    className: `relative inline-flex min-h-11 max-w-full items-center gap-2.5 px-5 py-2.5 font-medium transition duration-150 [overflow-wrap:anywhere] motion-reduce:transition-none ${FILLS[outlined ? 'outline' : fill]} ${FOCUS} ${className ?? ''}`,
    style: {
      borderRadius: CORNER_RADII[corners],
      // The hard shadow's colour
      '--card-button-edge': 'rgb(var(--color-foreground) / 0.85)',
      ...(lift && !outlined ? { boxShadow: SHADOWS[lift] } : {}),
    } as CSSProperties,
  };
};
