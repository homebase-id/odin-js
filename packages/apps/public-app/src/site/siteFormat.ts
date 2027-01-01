import {
  BACKGROUNDS,
  BUTTON_CORNERS,
  BUTTON_FILLS,
  BUTTON_SHADOWS,
  FONT_STACKS,
  GRADIENT_DIRECTIONS,
  PHOTO_DIMS,
  type CardButtons,
  type FontId,
} from '../cards/CardDesign';
import { font, isRecord, oneOf, readButtonLook } from '../cards/overrides';
import { WALLPAPERS } from '../cards/wallpapers';

// FORMAT.md describes the format: a site as JSON, every block and setting, and the rules. Change it there too.
// The server reads it as well, for the text it sends of a page (odin-core PublicPage/Sites/SiteReader.cs): what is
// dropped here is dropped there.

export const MAX_DEPTH = 6;
// As many posts as a list has without asking for more
export const MAX_LIMIT = 30;

const COLORS = ['page', 'surface', 'soft', 'primary', 'contrast'] as const;
const LEVELS = ['title', 'section', 'small'] as const;
const SIZES = ['small', 'medium', 'large', 'huge', 'giant'] as const;
const CORNERS = ['square', 'slight', 'rounded'] as const;
const PATTERNS = BACKGROUNDS.filter((id) => id !== 'none');

/** Every setting that is a name, with the names it can have. A setting of one block or part starts with its name. */
export const NAMES = {
  share: ['narrow', 'wide', 'fit'],

  width: ['text', 'page', 'full'],
  height: ['small', 'medium', 'large', 'screen'],
  place: ['top', 'middle', 'bottom'],
  space: ['none', 'small', 'medium', 'large', 'huge'],
  align: ['start', 'center', 'end'],
  corners: CORNERS,
  shadow: BUTTON_SHADOWS,
  overlap: ['small', 'half'],
  'background.color': COLORS,
  'background.gradient': COLORS,
  'background.direction': GRADIENT_DIRECTIONS,
  'background.dim': PHOTO_DIMS,
  'background.pattern': PATTERNS,

  'heading.level': LEVELS,
  'heading.size': SIZES,
  'text.from': ['about'],
  'text.size': ['small', 'medium', 'large'],
  'picture.shape': ['original', 'square', 'wide', 'tall'],
  'picture.corners': CORNERS,
  'icon.name': [
    'book',
    'cake',
    'calendar',
    'camera',
    'check',
    'clock',
    'coffee',
    'gift',
    'globe',
    'heart',
    'home',
    'mail',
    'music',
    'people',
    'phone',
    'place',
    'question',
    'shop',
    'star',
    'sun',
  ],
  'menu.look': ['pills', 'text'],

  'name.level': LEVELS,
  'name.size': SIZES,
  'photo.size': ['small', 'medium', 'large', 'full'],
  'photo.shape': ['circle', 'square', 'rounded'],
  'photo.overlap': ['half'],
  'bio.include': ['summary', 'full'],

  'style.colors': ['site'],
  'style.font': Object.keys(FONT_STACKS) as FontId[],
  'style.headingFont': Object.keys(FONT_STACKS) as FontId[],
  'buttons.fill': BUTTON_FILLS,
  'buttons.corners': BUTTON_CORNERS,
  'buttons.shadow': BUTTON_SHADOWS,
} as const;
type Name<K extends keyof typeof NAMES> = (typeof NAMES)[K][number];

/** What a picture can be, besides the owner's own banner and photo */
export const PICTURES = ['banner', 'photo', ...WALLPAPERS.map((wallpaper) => wallpaper.id)];

type ListDefaults = { columns?: number; limit?: number; space?: Name<'space'> };
type ListKind =
  | 'experience'
  | 'social'
  | 'links'
  | 'posts'
  | 'channels'
  | 'pictures'
  | 'connections';
// The first look is the default. A look has columns and space when it says one; columns 0 is as many as fit
export const LISTS: Record<
  ListKind,
  { looks: Record<string, ListDefaults>; names?: string[]; include?: string[] }
> = {
  experience: { looks: { cards: { columns: 1, space: 'small' }, list: {} }, names: [] },
  social: { looks: { icons: {}, buttons: { space: 'small' } }, names: [] },
  links: {
    looks: { buttons: { columns: 0, space: 'small' }, list: {} },
    names: ['own', 'social'],
    include: ['own'],
  },
  posts: { looks: { list: {}, rows: {}, cards: { columns: 3, limit: 6, space: 'medium' } } },
  channels: {
    looks: { cards: { columns: 3, space: 'small' }, list: {}, buttons: { space: 'small' } },
  },
  pictures: {
    looks: {
      rows: { limit: 12, space: 'small' },
      cards: { columns: 4, limit: 12, space: 'small' },
    },
  },
  connections: {
    looks: { cards: { columns: 3, space: 'small' } },
    names: ['connections', 'following'],
    include: ['connections', 'following'],
  },
};

export type Align = Name<'align'>;
export type Space = Name<'space'>;
export type Color = Name<'background.color'>;
export type Level = Name<'heading.level'>;
export type Size = Name<'heading.size'>;
export type IconName = Name<'icon.name'>;
type Corners = Name<'corners'>;

export type Background = { pattern?: Name<'background.pattern'> } & (
  | { color: Color }
  | { gradient: Color; direction: Name<'background.direction'> }
  | { picture: string; dim?: Name<'background.dim'> }
  | { color?: undefined }
);

type Common = { share?: Name<'share'> };
export type ContainerBlock = Common & {
  kind: 'box' | 'row' | 'grid';
  background?: Background;
  width?: Name<'width'>;
  height?: Name<'height'>;
  place?: Name<'place'>;
  space?: Space;
  align?: Align;
  corners?: Corners;
  border?: boolean;
  shadow?: NonNullable<CardButtons['shadow']>;
  overlap?: Name<'overlap'>;
  reverse?: boolean;
  columns?: number;
  blocks: Block[];
};
export type ListBlock = Common & {
  kind: ListKind;
  look: string;
  columns?: number;
  limit?: number;
  space?: Space;
  include?: string[];
  title?: string;
  outlined?: boolean;
};
export type LeafBlock = Common &
  (
    | { kind: 'heading'; text: string; level: Level; size?: Size }
    | {
        kind: 'text';
        markdown?: string;
        from?: Name<'text.from'>;
        size: Name<'text.size'>;
        quiet?: boolean;
      }
    | {
        kind: 'picture';
        picture: string;
        description: string;
        shape: Name<'picture.shape'>;
        corners?: Corners;
      }
    | { kind: 'button'; label: string; link: string; outlined?: boolean }
    | { kind: 'icon'; name: IconName }
    | { kind: 'line' }
    | { kind: 'menu'; look: Name<'menu.look'> }
    | { kind: 'name'; level: Level; size?: Size }
    | {
        kind: 'photo';
        size: Name<'photo.size'>;
        shape: Name<'photo.shape'>;
        overlap?: Name<'photo.overlap'>;
      }
    | { kind: 'banner' }
    | { kind: 'status' }
    | { kind: 'follow' }
    | { kind: 'bio'; include: string[] }
  );
export type DetailsBlock = Common & { kind: 'details'; title: string; blocks: Block[] };
export type Block = ContainerBlock | ListBlock | LeafBlock | DetailsBlock;
type SitePage = { address: string; title: string; blocks: Block[] };
export type SiteStyle = {
  colors: 'site';
  font?: FontId;
  headingFont?: FontId;
  buttons?: Pick<CardButtons, 'fill' | 'corners' | 'shadow'>;
};
export type Site = {
  version: 1;
  style: SiteStyle;
  top: Block[];
  home: string;
  pages: SitePage[];
};

export const isContainer = (block: Block): block is ContainerBlock =>
  block.kind === 'box' || block.kind === 'row' || block.kind === 'grid';

type Raw = Record<string, unknown>;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
const flag = (value: unknown) => (value === true ? true : undefined);
const whole = (value: unknown, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max
    ? value
    : undefined;
const named = <K extends keyof typeof NAMES>(setting: K, value: unknown): Name<K> | undefined =>
  oneOf<Name<K>>(NAMES[setting], value);
const defined = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

const ADDRESS = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** What answers at these addresses isn't the homepage but the server, an app or a file */
export const RESERVED = [
  'action',
  'api',
  'apps',
  'assets',
  'authorization-code-callback',
  'capi',
  'card',
  'cards',
  'cdn',
  'config',
  'emoji',
  'ffmpeg-wasm',
  'fonts',
  'healthz',
  'home-preview',
  'homepage-templates',
  'icons',
  'linked',
  'owner',
  'ping',
  'preview',
  'pub',
  'ssr',
  'swagger',
  'test-shutdown',
];
export const PAGE_LINK = /^\/([a-z0-9-]*)$/;

// URL.canParse is missing in browsers that are still around
const canParse = (url: string) => {
  try {
    return !!new URL(url);
  } catch {
    return false;
  }
};

/** https, http, mailto or a page of the site; anything else (javascript:, data:, //host) is no link */
export const readLink = (value: unknown, addresses: string[]): string | undefined => {
  const link = text(value);
  if (!link) return undefined;
  const page = PAGE_LINK.exec(link);
  if (page) return !page[1] || addresses.includes(page[1]) ? link : undefined;
  if (/^mailto:[^\s]+$/i.test(link)) return link;
  return /^https?:\/\/[^\s/]/i.test(link) && canParse(link) ? link : undefined;
};

const readBackground = (raw: unknown): Background | undefined => {
  if (!isRecord(raw)) return undefined;
  const pattern = named('background.pattern', raw.pattern);
  const picture = oneOf(PICTURES, raw.picture);
  if (picture) return defined({ picture, dim: named('background.dim', raw.dim), pattern });
  const gradient = named('background.gradient', raw.gradient);
  if (gradient)
    return defined({
      gradient,
      direction: named('background.direction', raw.direction) ?? 'down',
      pattern,
    });
  const color = named('background.color', raw.color);
  return color || pattern ? defined({ color, pattern } as Background) : undefined;
};

const readBlocks = (raw: unknown, addresses: string[], depth: number): Block[] =>
  list(raw).flatMap((entry) => {
    const block = isRecord(entry) ? readBlock(entry, addresses, depth) : undefined;
    if (!block) return [];
    return [defined({ ...block, share: named('share', (entry as Raw).share) })];
  });

// Channels have no known names, so any will do
const readInclude = (raw: unknown, names?: readonly string[], otherwise?: readonly string[]) => {
  const include = list(raw).filter(
    (name): name is string => typeof name === 'string' && (names ? names.includes(name) : !!name)
  );
  return include.length ? include : otherwise && [...otherwise];
};

const readBlock = (raw: Raw, addresses: string[], depth: number): Block | undefined => {
  const kind = raw.kind;
  switch (kind) {
    case 'box':
    case 'row':
    case 'grid':
      if (depth >= MAX_DEPTH) return undefined;
      return {
        kind,
        background: readBackground(raw.background),
        width: named('width', raw.width),
        height: named('height', raw.height),
        place: named('place', raw.place),
        space: named('space', raw.space),
        align: named('align', raw.align),
        corners: named('corners', raw.corners),
        border: flag(raw.border),
        shadow: named('shadow', raw.shadow),
        overlap: named('overlap', raw.overlap),
        reverse: kind === 'row' ? flag(raw.reverse) : undefined,
        columns: kind === 'grid' ? (whole(raw.columns, 6) ?? 3) : undefined,
        blocks: readBlocks(raw.blocks, addresses, depth + 1),
      };
    case 'details': {
      const title = text(raw.title);
      if (!title || depth >= MAX_DEPTH) return undefined;
      return { kind, title, blocks: readBlocks(raw.blocks, addresses, depth + 1) };
    }
    case 'heading': {
      const words = text(raw.text);
      if (!words) return undefined;
      return {
        kind,
        text: words,
        level: named('heading.level', raw.level) ?? 'section',
        size: named('heading.size', raw.size),
      };
    }
    case 'text': {
      const markdown = text(raw.markdown);
      const from = markdown ? undefined : named('text.from', raw.from);
      if (!markdown && !from) return undefined;
      return {
        kind,
        markdown,
        from,
        size: named('text.size', raw.size) ?? 'medium',
        quiet: flag(raw.quiet),
      };
    }
    case 'picture': {
      const picture = oneOf(PICTURES, raw.picture);
      if (!picture) return undefined;
      return {
        kind,
        picture,
        description: text(raw.description) ?? '',
        shape: named('picture.shape', raw.shape) ?? 'original',
        corners: named('picture.corners', raw.corners),
      };
    }
    case 'button': {
      const label = text(raw.label);
      const link = readLink(raw.link, addresses);
      return label && link ? { kind, label, link, outlined: flag(raw.outlined) } : undefined;
    }
    case 'icon': {
      const name = named('icon.name', raw.name);
      return name && { kind, name };
    }
    case 'menu':
      return { kind, look: named('menu.look', raw.look) ?? 'pills' };
    case 'name':
      return {
        kind,
        level: named('name.level', raw.level) ?? 'title',
        size: named('name.size', raw.size),
      };
    case 'photo':
      return {
        kind,
        size: named('photo.size', raw.size) ?? 'medium',
        shape: named('photo.shape', raw.shape) ?? 'circle',
        overlap: named('photo.overlap', raw.overlap),
      };
    case 'bio':
      return {
        kind,
        include: readInclude(raw.include, NAMES['bio.include'], NAMES['bio.include']) ?? [],
      };
    case 'line':
    case 'banner':
    case 'status':
    case 'follow':
      return { kind };
    default: {
      if (typeof kind !== 'string' || !Object.hasOwn(LISTS, kind)) return undefined;
      const name = kind as ListKind;
      const { looks, names, include } = LISTS[name];
      const look = oneOf(Object.keys(looks), raw.look) ?? Object.keys(looks)[0];
      const own = looks[look];
      return {
        kind: name,
        look,
        columns:
          own.columns === undefined ? undefined : whole(raw.columns, 6) || own.columns || undefined,
        limit: whole(raw.limit, MAX_LIMIT) ?? own.limit,
        space: own.space && (named('space', raw.space) ?? own.space),
        include: readInclude(raw.include, names, include),
        title: text(raw.title),
        outlined: flag(raw.outlined),
      };
    }
  }
};

const readStyle = (raw: unknown): SiteStyle => {
  if (!isRecord(raw)) return { colors: 'site' };
  const buttons = isRecord(raw.buttons) ? defined(readButtonLook(raw.buttons)) : {};
  return defined({
    colors: 'site' as const,
    font: font(raw.font),
    headingFont: font(raw.headingFont) ?? font(raw.font),
    buttons: Object.keys(buttons).length ? buttons : undefined,
  });
};

const EMPTY_PAGE: SitePage = { address: 'home', title: '', blocks: [] };

export const readSite = (json: unknown): Site => {
  const raw = isRecord(json) ? json : {};
  const entries: { address: string; raw: Raw }[] = [];
  for (const entry of list(raw.pages)) {
    if (!isRecord(entry) || typeof entry.address !== 'string') continue;
    const { address } = entry;
    if (!ADDRESS.test(address) || RESERVED.includes(address)) continue;
    if (entries.some((page) => page.address === address)) continue;
    entries.push({ address, raw: entry });
  }
  const addresses = entries.map((page) => page.address);
  const pages = entries.map((page) => ({
    address: page.address,
    title: text(page.raw.title) ?? page.address,
    blocks: readBlocks(page.raw.blocks, addresses, 0),
  }));
  return {
    version: 1,
    style: readStyle(raw.style),
    top: readBlocks(raw.top, addresses, 0),
    home: oneOf(addresses, raw.home) ?? addresses[0] ?? EMPTY_PAGE.address,
    pages: pages.length ? pages : [EMPTY_PAGE],
  };
};

/** For the homepage, which shows something else when a site has no page */
export const readActiveSite = (json: unknown): Site | undefined => {
  const site = readSite(json);
  return site.pages[0] === EMPTY_PAGE ? undefined : site;
};
