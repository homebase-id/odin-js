import {
  BACKGROUNDS,
  BUTTON_SHADOWS,
  GRADIENT_DIRECTIONS,
  PHOTO_DIMS,
  type BackgroundId,
  type CardButtons,
  type FontId,
} from '../cards/CardDesign';
import { font, isRecord, oneOf, readButtonLook } from '../cards/overrides';
import { WALLPAPERS } from '../cards/wallpapers';

/*
 * A site as JSON: pages of general blocks. readSite takes any JSON and returns a site that can be drawn: it never
 * throws, an unknown block is dropped and an unknown value falls back to its default.
 *
 *   { version 1, style, top [block], home address, pages [{ address, title, blocks [block] }] }
 *
 *   style  { colors "site", font, headingFont (default font) FONT_STACKS keys, buttons { fill, corners, shadow } }
 *   top    drawn above every page; home is the first page unless it names one
 *   address  a-z, 0-9 and "-"; a repeated one is dropped
 *
 * Every block is { kind, ...settings } and takes
 *   share  "narrow"|"wide"|"fit"  in a row: a third of it, two thirds, or as wide as what is in it; without one, what
 *          the others leave
 *
 * Containers { box | row | grid, blocks }, at most MAX_DEPTH deep (details counts too), all take
 *   background  { color a COLORS role }
 *             | { gradient a COLORS role, direction GRADIENT_DIRECTIONS (default down) }
 *             | { picture, dim PHOTO_DIMS (default medium when the container holds blocks) }
 *               each with an optional pattern, a card BACKGROUNDS id
 *   width    "text"|"page"|"full"   default page on a page, all there is inside a container
 *   height   "small"|"medium"|"large"|"screen"   at least this high; screen fills what the page leaves
 *   place    "top"|"middle"|"bottom"   where the blocks sit in that height (default middle)
 *   space    SPACES   the gap between blocks, and the room round them, which depends on where the container is:
 *              directly on a page, the room above and below it (none for a full width one is none at its sides either);
 *              inside another container, padding, when it has a background, border or shadow; else only the gap.
 *              Default medium; directly in top the room above and below is then small
 *   align    "start"|"center"|"end"; a box in a row takes the row's while they are below each other
 *   corners  a button's, without pill;  border bool;  shadow BUTTON_SHADOWS
 *   overlap  "small"|"half"   moves up over the block above
 *   row      reverse bool: the first block is last beside each other, and still first below each other
 *   grid     columns 1..6 (default 3)
 *
 * Content
 *   heading  { text, level "title"|"section"|"small" (default section), size SIZES }
 *   text     { markdown, size "small"|"medium"|"large", quiet bool }  Markdown without HTML, or
 *            { richText } today's stored About text, drawn as it is until it is converted
 *   picture  { picture, description, shape "original"|"square"|"wide"|"tall", corners }
 *   button   { label, link, outlined bool }
 *   icon     { name ICON_NAMES }
 *   line     {}
 *   details  { title, blocks }
 *   menu     { look "pills"|"text" }   the site's pages
 *
 * Profile, always up to date
 *   name     { level as heading (default title), size }     photo { size "small".."full", shape, overlap }
 *   banner   status   follow   {}                           bio { include "summary"|"full" }
 *   lists take { look, columns, limit, space, include, title }: LISTS says which looks and names each has, and what
 *   columns, limit and include are when they aren't given (no limit is all there are, no columns as many as fit).
 *   title is a section heading that is only there when the list is. include on posts, channels and pictures names
 *   channels by their address, all of them when it isn't given. channels as a list is there to choose from, so with
 *   neither include nor limit it isn't drawn for a single channel.
 *
 * A picture is "banner", "photo" or a WALLPAPERS id. A link is https, http, mailto or "/address" of a page.
 */
export const MAX_DEPTH = 6;
const ALIGNS = ['start', 'center', 'end'] as const;
const SPACES = ['none', 'small', 'medium', 'large', 'huge'] as const;
const COLORS = ['page', 'surface', 'soft', 'primary', 'contrast'] as const;
const LEVELS = ['title', 'section', 'small'] as const;
const SIZES = ['small', 'medium', 'large', 'huge', 'giant'] as const;
export const ICON_NAMES = [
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
] as const;
const CORNERS = ['square', 'slight', 'rounded'] as const;
const SHARES = ['narrow', 'wide', 'fit'] as const;
const PICTURE_SHAPES = ['original', 'square', 'wide', 'tall'] as const;

const BIO_PARTS = ['summary', 'full'];

type ListDefaults = { columns?: number; limit?: number };
type ListKind =
  | 'experience'
  | 'social'
  | 'links'
  | 'posts'
  | 'channels'
  | 'pictures'
  | 'connections';
// The first look is the default. `names` are what include can hold, and `include` what it holds when it isn't given
const LISTS: Record<
  ListKind,
  { looks: Record<string, ListDefaults>; names?: string[]; include?: string[] }
> = {
  experience: { looks: { cards: { columns: 1 }, list: {} }, names: [] },
  social: { looks: { icons: {}, buttons: {} }, names: [] },
  links: { looks: { buttons: {}, list: {} }, names: ['own', 'social'], include: ['own'] },
  posts: { looks: { list: {}, rows: {}, cards: { columns: 3, limit: 6 } } },
  channels: { looks: { cards: { columns: 3 }, list: {}, buttons: {} } },
  pictures: { looks: { rows: { limit: 12 }, cards: { columns: 4, limit: 12 } } },
  connections: {
    looks: { cards: { columns: 3 } },
    names: ['connections', 'following'],
    include: ['connections', 'following'],
  },
};

type OneOf<T extends readonly unknown[]> = T[number];
export type Align = OneOf<typeof ALIGNS>;
export type Space = OneOf<typeof SPACES>;
export type Color = OneOf<typeof COLORS>;
export type Level = OneOf<typeof LEVELS>;
export type Size = OneOf<typeof SIZES>;
export type IconName = OneOf<typeof ICON_NAMES>;
type Corners = (typeof CORNERS)[number];
type Dim = OneOf<typeof PHOTO_DIMS>;

export type Background = { pattern?: BackgroundId } & (
  | { color: Color }
  | { gradient: Color; direction: OneOf<typeof GRADIENT_DIRECTIONS> }
  | { picture: string; dim?: Dim }
  | { color?: undefined }
);

type Common = { share?: OneOf<typeof SHARES> };
export type ContainerBlock = Common & {
  kind: 'box' | 'row' | 'grid';
  background?: Background;
  width?: 'text' | 'page' | 'full';
  height?: 'small' | 'medium' | 'large' | 'screen';
  place?: 'top' | 'middle' | 'bottom';
  space?: Space;
  align?: Align;
  corners?: Corners;
  border?: boolean;
  shadow?: NonNullable<CardButtons['shadow']>;
  overlap?: 'small' | 'half';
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
        richText?: string | Record<string, unknown>[];
        size: 'small' | 'medium' | 'large';
        quiet?: boolean;
      }
    | {
        kind: 'picture';
        picture: string;
        description: string;
        shape: OneOf<typeof PICTURE_SHAPES>;
        corners?: Corners;
      }
    | { kind: 'button'; label: string; link: string; outlined?: boolean }
    | { kind: 'icon'; name: IconName }
    | { kind: 'line' }
    | { kind: 'menu'; look: 'pills' | 'text' }
    | { kind: 'name'; level: Level; size?: Size }
    | {
        kind: 'photo';
        size: 'small' | 'medium' | 'large' | 'full';
        shape: 'circle' | 'square' | 'rounded';
        overlap?: 'half';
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
const defined = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

const MAX_LIMIT = 60;
const ADDRESS = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const PAGE_LINK = /^\/([a-z0-9-]*)$/;

const picture = (value: unknown) =>
  value === 'banner' || value === 'photo' || WALLPAPERS.some((w) => w.id === value)
    ? (value as string)
    : undefined;

/** https, http, mailto or a page of the site; anything else (javascript:, data:, //host) is no link */
export const readLink = (value: unknown, addresses: string[]): string | undefined => {
  const link = text(value);
  if (!link) return undefined;
  const page = PAGE_LINK.exec(link);
  if (page) return !page[1] || addresses.includes(page[1]) ? link : undefined;
  if (/^mailto:[^\s]+$/i.test(link)) return link;
  return /^https?:\/\/[^\s/]/i.test(link) && URL.canParse(link) ? link : undefined;
};

const readBackground = (raw: unknown): Background | undefined => {
  if (!isRecord(raw)) return undefined;
  const pattern = oneOf(
    BACKGROUNDS.filter((id) => id !== 'none'),
    raw.pattern
  );
  const name = picture(raw.picture);
  if (name) return defined({ picture: name, dim: oneOf(PHOTO_DIMS, raw.dim), pattern });
  const gradient = oneOf(COLORS, raw.gradient);
  if (gradient)
    return defined({
      gradient,
      direction: oneOf(GRADIENT_DIRECTIONS, raw.direction) ?? 'down',
      pattern,
    });
  const color = oneOf(COLORS, raw.color);
  return color || pattern ? defined({ color, pattern } as Background) : undefined;
};

const readBlocks = (raw: unknown, addresses: string[], depth: number): Block[] =>
  list(raw).flatMap((entry) => {
    const block = isRecord(entry) ? readBlock(entry, addresses, depth) : undefined;
    if (!block) return [];
    return [defined({ ...block, share: oneOf(SHARES, (entry as Raw).share) })];
  });

// Channels have no known names, so any will do
const readInclude = (raw: unknown, names?: string[], otherwise?: string[]) => {
  const include = list(raw).filter(
    (name): name is string => typeof name === 'string' && (names ? names.includes(name) : !!name)
  );
  return include.length ? include : otherwise;
};

const readBlock = (raw: Raw, addresses: string[], depth: number): Block | undefined => {
  const kind = raw.kind;
  const corners = oneOf(CORNERS, raw.corners);
  switch (kind) {
    case 'box':
    case 'row':
    case 'grid':
      if (depth >= MAX_DEPTH) return undefined;
      return {
        kind,
        background: readBackground(raw.background),
        width: oneOf(['text', 'page', 'full'] as const, raw.width),
        height: oneOf(['small', 'medium', 'large', 'screen'] as const, raw.height),
        place: oneOf(['top', 'middle', 'bottom'] as const, raw.place),
        space: oneOf(SPACES, raw.space),
        align: oneOf(ALIGNS, raw.align),
        corners,
        border: flag(raw.border),
        shadow: oneOf(BUTTON_SHADOWS, raw.shadow),
        overlap: oneOf(['small', 'half'] as const, raw.overlap),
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
        level: oneOf(LEVELS, raw.level) ?? 'section',
        size: oneOf(SIZES, raw.size),
      };
    }
    case 'text': {
      const markdown = text(raw.markdown);
      const richText = markdown
        ? undefined
        : (text(raw.richText) ??
          (Array.isArray(raw.richText) && raw.richText.length
            ? (raw.richText as Raw[])
            : undefined));
      if (!markdown && !richText) return undefined;
      return {
        kind,
        markdown,
        richText,
        size: oneOf(['small', 'medium', 'large'] as const, raw.size) ?? 'medium',
        quiet: flag(raw.quiet),
      };
    }
    case 'picture': {
      const name = picture(raw.picture);
      if (!name) return undefined;
      return {
        kind,
        picture: name,
        description: text(raw.description) ?? '',
        shape: oneOf(PICTURE_SHAPES, raw.shape) ?? 'original',
        corners,
      };
    }
    case 'button': {
      const label = text(raw.label);
      const link = readLink(raw.link, addresses);
      return label && link ? { kind, label, link, outlined: flag(raw.outlined) } : undefined;
    }
    case 'icon': {
      const name = oneOf(ICON_NAMES, raw.name);
      return name && { kind, name };
    }
    case 'menu':
      return { kind, look: oneOf(['pills', 'text'] as const, raw.look) ?? 'pills' };
    case 'name':
      return {
        kind,
        level: oneOf(LEVELS, raw.level) ?? 'title',
        size: oneOf(SIZES, raw.size),
      };
    case 'photo':
      return {
        kind,
        size: oneOf(['small', 'medium', 'large', 'full'] as const, raw.size) ?? 'medium',
        shape: oneOf(['circle', 'square', 'rounded'] as const, raw.shape) ?? 'circle',
        overlap: oneOf(['half'] as const, raw.overlap),
      };
    case 'bio':
      return { kind, include: readInclude(raw.include, BIO_PARTS, BIO_PARTS) ?? BIO_PARTS };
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
      return {
        kind: name,
        look,
        columns: whole(raw.columns, 6) ?? looks[look].columns,
        limit: whole(raw.limit, MAX_LIMIT) ?? looks[look].limit,
        space: oneOf(SPACES, raw.space),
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
    if (!ADDRESS.test(address) || entries.some((page) => page.address === address)) continue;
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
