import { readableShade, toHex } from './colour';
import { PATTERN_STRENGTH_VALUES, shownDim, veiled, WALLPAPER_TEXT } from './parts/backdrop';
import { WALLPAPERS } from './wallpapers';
import {
  BACKDROP_KINDS,
  BACKGROUNDS,
  BLOCK_KINDS,
  BUTTON_CORNERS,
  BUTTON_FILLS,
  BUTTON_SHADOWS,
  FONT_STACKS,
  BANNER_DESIGNS,
  HEADER_DESIGNS,
  HEADER_LAYOUTS,
  HEADER_SOURCES,
  GRADIENT_DIRECTIONS,
  isStatement,
  PATTERN_STRENGTHS,
  PHOTO_DIMS,
  PHOTO_SOURCES,
  PORTRAIT_SIZES,
  PRESENTATIONS,
  SHAPES,
  SOCIALS,
  type Backdrop,
  type BackgroundId,
  type BlockKind,
  type CardButtons,
  type CardDesign,
  type CardHeader,
  type FontId,
  type Portrait,
  type Presentation,
  type SocialsVariant,
} from './CardDesign';
import type { CardData, CardItem } from './useCardData';

/*
 * CardOverrides: the `overrides` object of a profile_card attribute, and of a RenderRequest in app mode.
 * Every key is optional; anything invalid is dropped and the preset's value stays. Unknown keys are ignored.
 *   palette   { ground, ink, muted, accent, surface, surfaceInk }  each "#rrggbb"
 *   type      { display, text, label } each a FONT_STACKS key; displayCase "none"|"upper"|"italic-2nd-line"
 *   portraits [{ size "small"|"medium"|"large" (default medium), source "photo"|"header", shape "circle"|"square"|"rounded"|"ellipse", ring 0..12,
 *               shadow "soft"|"hard", tilt -15..15, tape bool, mono bool }]  (max 2; replaces the preset's list)
 *   blocks    [{ kind "links"|"moments"|"posts", presentation "bare"|"boxed"|"row"|"button"|"label" }]
 *             existing kinds only, first mention wins; listed order is the order, unlisted kinds are hidden;
 *             "label" is a full-width button with only its centred label
 *   socials   "glyphs"|"bar"|"wordmark"|"handles"
 *   background "default"|"none"|a BACKGROUNDS pattern; "default" keeps the preset's own art, "none" drops it too
 *              or "gradient"|"photo", drawn as `backdrop` says; not on poster, whose ground is already a photo.
 *              A plain colour is "none" with palette.ground.
 *              A STATEMENT_PATTERNS one drops the preset art, is bold (whole) unless backdrop.strength tones it down, and is drawn over the whole card, in the
 *              ground and a shade of it (statementShade); muted text takes the ink, and ink under AA on the shade gets
 *              a ground plate behind each text block (textPlateVars), as do socials under 3:1.
 *   backdrop  a pattern: { strength 0..1 or "subtle"|"medium"|"bold" (default subtle) }; the names are 0.3, 0.6 and 1.
 *               A number is clamped to 0.1..1 (Plain is the way to no pattern) and rounded to 2 decimals; anything
 *               else is the default. Line art is drawn at the opacity under which text keeps AA at 0.3, 0.16 at
 *               0.6 and 0.4 at 1, in straight lines between and down to none at 0; above 0.3 it fades out behind
 *               the header, and above 0.6 outline buttons get a ground plate. A statement pattern's opacity is
 *               the strength itself.
 *               colour "#rrggbb" draws the pattern's marks in it, at the same strength, and the contrast checks
 *               judge it; absent or bad, line art takes the accent and a statement pattern the shade.
 *             "gradient": { from, to "#rrggbb", direction "down"|"diagonal"|"across"|"glow" (default down),
 *               stops ["#rrggbb"] (3 or 4), noise bool, animate bool }
 *               stops draws a mesh: a blend of all of them in the direction, under soft glows of all but the first
 *               at places the direction sets. from and to stay required, the first and last stop, so an older
 *               reader draws a two-colour gradient. Stops of another length or with a bad colour are dropped.
 *               noise true lays a fine still grain over the gradient; it shifts no colour on average, so text reads
 *               as without. animate true pans the gradient slowly back and forth, not under prefers-reduced-motion.
 *               Ink and the rest of the palette stay as set (the editor offers only gradients the ink reads on);
 *               the ground is drawn as the gradient's start (glow: its edge), for the page's edges.
 *             "photo": { source "photo"|"header"|"own" (default photo), dim "light"|"medium"|"strong" (default medium) }
 *               The profile photo, the site's header image or the card's own photo (ownPhoto), centre-cropped,
 *               under a black dim, with white text, translucent white surfaces and a near-black ground (shown
 *               alone when that image is missing);
 *               an accent under 3:1 on that ground is drawn as the nearest shade of its hue that reaches 3:1.
 *             "wallpaper": { id a WALLPAPERS id, dim "light"|"medium"|"strong" (default medium) }
 *               A curated image from /cards/wallpapers, centre-cropped under a veil of its tone: black with white text
 *               on a dark one, white with near-black text on a light one. A dim under which the text would drop below
 *               4.5:1 is drawn as the next stronger one. Ground, ink and muted follow the tone. A dark one takes the
 *               photo backdrop's surface, surfaceInk and accent rule; a light one keeps the palette's surfaces, and
 *               an accent under 3:1 on its ground takes the same nearest shade. On either, 3:1 is also needed on
 *               the veiled block furthest towards the text. An unknown id keeps the preset.
 *             An unknown kind or an incomplete backdrop keeps the preset, as an older reader does for both.
 *   header    { layout "classic"|"hero"|"banner" (default classic), source "photo"|"header"|"own"|"none" (default photo) }
 *             hero: the image large across the top, fading into the ground, with the name and bio on its faded end.
 *             banner: the image as a strip across the top, the first portrait overlapping its lower edge.
 *             source picks the profile photo, the site's header image or the card's own photo, or "none" for no
 *             banner, drawn as a missing image. A banner of the profile photo is a band of its colours; over a photo
 *             or wallpaper backdrop it is no band: see-through on links and board, missing on BANNER_DESIGNS.
 *             Only links and board draw them (HEADER_DESIGNS); the other designs, a missing image and an unknown
 *             layout draw the classic header, as an older reader does.
 *             BANNER_DESIGNS draw their own banner whatever the layout says: source alone picks its image (default
 *             header), and a missing image is the design's no-banner arrangement.
 *   buttons   { fill "solid"|"glass"|"outline", corners "square"|"slight"|"rounded"|"pill",
 *               shadow "none"|"soft"|"strong"|"hard" }
 *             the look of boxed, button and label blocks (not bare or row, not socials); a missing part keeps
 *             that block's own look. solid is palette.surface with surfaceInk; glass and outline use ink
 *             colour, textColour "#rrggbb": the owner's button colours, over any fill, backdrop and block look:
 *               solid (or no fill) is the colour with the text colour, else black or white, whichever reads;
 *               glass is frost tinted with the colour, its text the same;
 *               outline draws its ring in the colour and its label in the text colour, else the colour.
 *               Missing, the fill's own colours stay, as an older reader draws them.
 *   ownPhoto  { fileId uuid, key "crd_pht0" }  the card's own photo: a file on the standard profile drive with the
 *             card's ACL (the public card's anonymous and unencrypted, a circle card's encrypted for its circle).
 *             Not a design field: it is the image an "own" source draws. Dropped when either part is not a string.
 *   fields    { order [attribute id], hidden [attribute id], hiddenSections ["posts"] }  not a design field:
 *             applyFields drops the hidden name, bio summary, links, socials and posts from the site's data, shows
 *             the next visible status for a hidden one, and puts links and socials in order. App mode sends data
 *             already filtered and ordered, with links numbered, so nothing matches there.
 *             items [{ id uuid, kind "header"|"text", text }]  the headers and text blocks this card shows. The
 *             owner writes each once in the app's library; the id is the library id, the same on every card, and
 *             a card carries only the items its audience may read. They sit among the links by their ids in
 *             order (unlisted ones after the links), drop when hidden, and are drawn in the links block.
 *             At most 20; header up to 60, text up to 280 code points (longer is cut); plain text, never markup.
 *             App mode sends them in place in data.links instead, as { id, kind, text }.
 *             featured: attribute id  the link drawn as the design's featured link (the links design's
 *             featured tile; the top bar link on poster, board, collage and dossier; bento's hero). Unset, or
 *             naming no shown link, the first link is. App mode marks the link instead, featured: true.
 */
export type CardOverrides = {
  palette?: Partial<CardDesign['palette']>;
  type?: Partial<CardDesign['type']>;
  portraits?: Partial<Portrait>[];
  blocks?: { kind: BlockKind; presentation?: Presentation }[];
  socials?: SocialsVariant;
  background?: BackgroundId | (typeof BACKDROP_KINDS)[number] | 'default';
  backdrop?: Partial<{
    strength: string | number;
    colour: string;
    from: string;
    to: string;
    direction: string;
    source: string;
    dim: string;
    id: string;
    stops: string[];
    noise: boolean;
    animate: boolean;
  }>;
  header?: { layout?: string; source?: string };
  buttons?: CardButtons;
  ownPhoto?: { fileId?: string; key?: string };
  fields?: {
    order?: string[];
    hidden?: string[];
    hiddenSections?: string[];
    items?: CardItem[];
    featured?: string;
  };
};

const DISPLAY_CASES = ['none', 'upper', 'italic-2nd-line'] as const;
const SOURCES = ['photo', 'header'] as const;
const SHADOWS = ['soft', 'hard'] as const;
const MAX_PORTRAITS = 2;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined =>
  typeof value === 'string' && (list as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
const MIN_PATTERN_STRENGTH = 0.1;
const patternStrength = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value))
    return Math.round(Math.min(Math.max(value, MIN_PATTERN_STRENGTH), 1) * 100) / 100;
  const name = oneOf(PATTERN_STRENGTHS, value);
  return name && PATTERN_STRENGTH_VALUES[name];
};
const colour = (value: unknown) =>
  typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : undefined;
export const font = (value: unknown): FontId | undefined =>
  typeof value === 'string' && Object.hasOwn(FONT_STACKS, value) ? (value as FontId) : undefined;
const inRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : undefined;
const flag = (value: unknown) => (typeof value === 'boolean' ? value : undefined);

export const readButtonLook = (raw: Record<string, unknown>) => ({
  fill: oneOf(BUTTON_FILLS, raw.fill),
  corners: oneOf(BUTTON_CORNERS, raw.corners),
  shadow: oneOf(BUTTON_SHADOWS, raw.shadow),
});

const defined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

const portrait = (raw: unknown, base: Portrait | undefined): Portrait | undefined => {
  if (!isRecord(raw)) return undefined;
  const source = oneOf(SOURCES, raw.source) ?? base?.source;
  const shape = oneOf(SHAPES, raw.shape) ?? base?.shape;
  if (!source || !shape) return undefined;
  return {
    ...base,
    ...defined({
      ring: inRange(raw.ring, 0, 12),
      shadow: oneOf(SHADOWS, raw.shadow),
      tilt: inRange(raw.tilt, -15, 15),
      tape: flag(raw.tape),
      mono: flag(raw.mono),
      size: oneOf(PORTRAIT_SIZES, raw.size),
    }),
    source,
    shape,
  };
};

export const applyOverrides = (preset: CardDesign, overrides: unknown): CardDesign => {
  if (!isRecord(overrides)) return preset;
  const design: CardDesign = { ...preset };

  if (isRecord(overrides.palette)) {
    const p = overrides.palette;
    design.palette = {
      ...preset.palette,
      ...defined({
        ground: colour(p.ground),
        ink: colour(p.ink),
        muted: colour(p.muted),
        accent: colour(p.accent),
        surface: colour(p.surface),
        surfaceInk: colour(p.surfaceInk),
      }),
    };
  }

  if (isRecord(overrides.type)) {
    const t = overrides.type;
    design.type = {
      ...preset.type,
      ...defined({
        display: font(t.display),
        text: font(t.text),
        label: font(t.label),
        displayCase: oneOf(DISPLAY_CASES, t.displayCase),
      }),
    };
  }

  if (Array.isArray(overrides.portraits)) {
    const list = overrides.portraits
      .slice(0, MAX_PORTRAITS)
      .map((raw, index) => portrait(raw, preset.portraits[index]))
      .filter((p): p is Portrait => !!p);
    if (list.length) design.portraits = list;
  }

  if (Array.isArray(overrides.blocks)) {
    const seen = new Set<BlockKind>();
    const list: CardDesign['blocks'] = [];
    for (const raw of overrides.blocks) {
      if (!isRecord(raw)) continue;
      const kind = oneOf(BLOCK_KINDS, raw.kind);
      if (!kind || seen.has(kind)) continue;
      const existing = preset.blocks.find((block) => block.kind === kind);
      if (!existing) continue;
      seen.add(kind);
      list.push({
        kind,
        presentation: oneOf(PRESENTATIONS, raw.presentation) ?? existing.presentation,
      });
    }
    if (list.length) design.blocks = list;
  }

  const socials = oneOf(SOCIALS, overrides.socials);
  if (socials) design.socials = socials;

  const background = oneOf(BACKGROUNDS, overrides.background);
  if (background) design.background = background;
  if (background === 'none' || isStatement(background))
    design.ground = { ...preset.ground, art: undefined };
  const pattern =
    background && background !== 'none' && isRecord(overrides.backdrop)
      ? overrides.backdrop
      : undefined;
  const strength = patternStrength(pattern?.strength);
  if (strength) design.patternStrength = strength;
  const patternColour = colour(pattern?.colour);
  if (patternColour) design.patternColour = patternColour;
  if (isStatement(background)) {
    design.patternStrength = strength ?? PATTERN_STRENGTH_VALUES.bold;
    design.palette = { ...design.palette, muted: design.palette.ink };
  }

  const header = readHeader(preset, overrides.header);
  if (header) design.header = header;

  if (isRecord(overrides.buttons)) {
    const b = overrides.buttons;
    const buttons = defined({
      ...readButtonLook(b),
      colour: colour(b.colour),
      textColour: colour(b.textColour),
    });
    if (Object.keys(buttons).length) design.buttons = buttons;
  }

  const backdrop =
    preset.layout === 'poster'
      ? undefined
      : readBackdrop(oneOf(BACKDROP_KINDS, overrides.background), overrides.backdrop);
  return backdrop ? withBackdrop(design, backdrop) : design;
};

// Dark glass over the dimmed photo
const PHOTO_ACCENT = '#7FD4E8';
const PHOTO_PALETTE = {
  ground: '#141414',
  ...WALLPAPER_TEXT.dark,
  surface: 'rgba(255,255,255,0.14)',
  surfaceInk: '#FFFFFF',
};

const meshStops = (value: unknown) =>
  Array.isArray(value) && value.length >= 3 && value.length <= 4 && value.every(colour)
    ? (value as string[])
    : undefined;

const readBackdrop = (kind: Backdrop['kind'] | undefined, raw: unknown): Backdrop | undefined => {
  const b = isRecord(raw) ? raw : {};
  if (kind === 'gradient') {
    const from = colour(b.from);
    const to = colour(b.to);
    const direction = oneOf(GRADIENT_DIRECTIONS, b.direction) ?? 'down';
    if (!from || !to) return undefined;
    const stops = meshStops(b.stops);
    return {
      kind,
      from,
      to,
      direction,
      ...(stops && { stops }),
      ...(flag(b.noise) && { noise: true as const }),
      ...(flag(b.animate) && { animate: true as const }),
    };
  }
  if (kind === 'photo')
    return {
      kind,
      source: oneOf(PHOTO_SOURCES, b.source) ?? 'photo',
      dim: oneOf(PHOTO_DIMS, b.dim) ?? 'medium',
    };
  if (kind === 'wallpaper') {
    const wallpaper = WALLPAPERS.find((w) => w.id === b.id);
    return wallpaper
      ? { kind, wallpaper, dim: shownDim(wallpaper, oneOf(PHOTO_DIMS, b.dim) ?? 'medium') }
      : undefined;
  }
  return undefined;
};

const darkGlass = (palette: CardDesign['palette'], ground: string, worst = ground) => ({
  ...palette,
  ...PHOTO_PALETTE,
  ground,
  accent: readableShade(palette.accent, ground, worst) ?? PHOTO_ACCENT,
});

const backdropPalette = (palette: CardDesign['palette'], backdrop: Backdrop) => {
  if (backdrop.kind === 'gradient') {
    const stops = backdrop.stops ?? [backdrop.from, backdrop.to];
    return {
      ...palette,
      ground: backdrop.direction === 'glow' ? stops[stops.length - 1] : stops[0],
    };
  }
  if (backdrop.kind === 'photo') return darkGlass(palette, PHOTO_PALETTE.ground);
  const { wallpaper, dim } = backdrop;
  const ground = toHex(veiled(wallpaper, dim, wallpaper.average));
  const worst = toHex(veiled(wallpaper, dim, wallpaper.extreme));
  if (wallpaper.tone === 'dark') return darkGlass(palette, ground, worst);
  const text = WALLPAPER_TEXT.light;
  return {
    ...palette,
    ...text,
    ground,
    accent: readableShade(palette.accent, ground, worst) ?? text.ink,
  };
};

// The ground also colours the page's edges and what layouts mix into it, so it follows the backdrop
const withBackdrop = (design: CardDesign, backdrop: Backdrop): CardDesign => ({
  ...design,
  backdrop,
  ground: { ...design.ground, art: undefined },
  palette: backdropPalette(design.palette, backdrop),
});

const readHeader = (preset: CardDesign, raw: unknown): CardHeader | undefined => {
  if (!isRecord(raw)) return undefined;
  if (BANNER_DESIGNS.includes(preset.layout)) {
    const source = oneOf(HEADER_SOURCES, raw.source);
    return source ? { layout: 'banner', source } : undefined;
  }
  if (!HEADER_DESIGNS.includes(preset.layout)) return undefined;
  const layout = oneOf(HEADER_LAYOUTS, raw.layout);
  if (!layout || layout === 'classic') return undefined;
  return { layout, source: oneOf(HEADER_SOURCES, raw.source) ?? 'photo' };
};

export const readImageRef = (raw: unknown): { fileId: string; key: string } | undefined =>
  isRecord(raw) && typeof raw.fileId === 'string' && typeof raw.key === 'string'
    ? { fileId: raw.fileId, key: raw.key }
    : undefined;

export const readOwnPhoto = (overrides: unknown) =>
  readImageRef(isRecord(overrides) ? overrides.ownPhoto : undefined);

const MAX_ITEMS = 20;
const ITEM_MAX: Record<CardItem['kind'], number> = { header: 60, text: 280 };
const ITEM_KINDS = ['header', 'text'] as const;

const readItem = (raw: unknown): CardItem | undefined => {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.text !== 'string')
    return undefined;
  const kind = oneOf(ITEM_KINDS, raw.kind);
  if (!kind) return undefined;
  const text = Array.from(raw.text.trim()).slice(0, ITEM_MAX[kind]).join('').trimEnd();
  return text ? { id: raw.id, kind, text } : undefined;
};

const readItems = (raw: unknown): CardItem[] =>
  (Array.isArray(raw) ? raw : [])
    .map(readItem)
    .filter((item): item is CardItem => !!item)
    .slice(0, MAX_ITEMS);

// App mode: the items arrive already placed among the links
export const readLinks = <L extends object>(entries: (L | CardItem)[]): (L | CardItem)[] => {
  let items = 0;
  return entries.flatMap<L | CardItem>((entry) => {
    if (!isRecord(entry) || !('kind' in entry)) return [entry];
    const item = readItem(entry);
    return item && items++ < MAX_ITEMS ? [item] : [];
  });
};

const guid = (id: string) => id.replace(/-/g, '').toLowerCase();
const guids = (value: unknown) =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map(guid) : [];

// The app writes dashed ids, the web reads them dashless. Listed ids lead in their order, the rest keep theirs.
export const applyFields = (
  data: CardData,
  overrides: unknown,
  ids: { name?: string; bio?: string; statuses?: { id: string; status: string }[] }
): CardData => {
  if (!isRecord(overrides) || !isRecord(overrides.fields)) return data;
  const hidden = new Set(guids(overrides.fields.hidden));
  const order = guids(overrides.fields.order);
  const sections = Array.isArray(overrides.fields.hiddenSections)
    ? overrides.fields.hiddenSections
    : [];
  const shown = (id?: string) => !id || !hidden.has(guid(id));
  const rank = (id?: string) => {
    const index = id ? order.indexOf(guid(id)) : -1;
    return index < 0 ? order.length : index;
  };
  const arrange = <T extends { id?: string }>(list: T[]) =>
    list.filter((item) => shown(item.id)).sort((a, b) => rank(a.id) - rank(b.id));
  const name = shown(ids.name);
  const featured =
    typeof overrides.fields.featured === 'string' ? guid(overrides.fields.featured) : undefined;
  const links = featured
    ? data.links.map((link) =>
        !('kind' in link) && guid(link.id) === featured ? { ...link, featured: true } : link
      )
    : data.links;
  return {
    ...data,
    firstName: name ? data.firstName : undefined,
    surName: name ? data.surName : undefined,
    displayName: name ? data.displayName : undefined,
    headline: ids.statuses ? ids.statuses.find((s) => shown(s.id))?.status : data.headline,
    bio: shown(ids.bio) ? data.bio : undefined,
    links: arrange([...links, ...readItems(overrides.fields.items)]),
    socials: arrange(data.socials),
    posts: sections.includes('posts') ? [] : data.posts,
  };
};
