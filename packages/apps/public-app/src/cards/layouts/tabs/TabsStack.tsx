import type { CSSProperties } from 'react';
import {
  CARD_FOCUS,
  CARD_TEXT_PLATE,
  ON_SURFACE,
  portraitZoom,
  type CardDesign,
  type LayoutProps,
  type Portrait,
} from '../../CardDesign';
import { contrast, flatten, mix, parseColour, toHex, type Rgb } from '../../colour';
import { ownerName } from '../../useCardData';
import { CardItemText } from '../../parts/Blocks';
import { CardPortrait, CornerPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage, nameStep } from '../../parts/Header';
import { CardSocials, SocialTiles } from '../../parts/Socials';
import { CardArrow } from '../../parts/Arrow';
import { EntryLink, numberedEntries, type NumberedEntry } from '../../parts/numbered';
import { PostThumbs, showsPosts } from '../../parts/PostThumbs';
import { imagePosts } from '../../parts/posts';

const PRESS = 'transition-colors duration-150 motion-reduce:transition-none';
// Where each tab sits along its folder, in turn, so neighbouring tabs never line up
const OFFSETS = ['0%', '22%', '12%', '40%'];
// The accent in the surface, deeper towards the back; past four the last two alternate so folders stay apart
const TINTS = [0.11, 0.22, 0.34, 0.46];

const SIZES = {
  card: {
    banner: 'h-[136px]',
    who: 'px-5 pb-5',
    // The avatar's start inset, width, the gap to the name and the room below it, in px
    clear: [20, 80, 12, 46],
    avatar: 'h-20 w-20 start-5 -top-10',
    avatarAlone: 'h-20 w-20 flex-none',
    name: ['text-[23px]', 'text-[20px]', 'text-[18px]'],
    headline: 'mt-1 text-[13px]',
    stack: 'px-2',
    fold: 'h-[42px]',
    tab: 'h-8 px-3 text-[13.5px] max-w-[60%]',
    // Ends where the next folder's body starts, so nothing of it shows under the open folder
    body: 'top-[31px] h-[42px]',
    under: 'h-[31px]',
    paneTop: 'pt-[31px]',
    pane: 'px-3 pt-4 pb-5',
    item: 'px-3',
    paneGrid: '',
    thumbs: 'mt-4 grid-cols-3 h-24',
    bio: 'text-[13px] leading-[1.45]',
    posts: 3,
  },
  page: {
    banner: 'h-[280px]',
    who: 'px-10 pb-8',
    clear: [40, 136, 8, 42],
    avatar: 'h-[136px] w-[136px] start-10 -top-[68px]',
    avatarAlone: 'h-[136px] w-[136px] flex-none',
    name: ['text-[44px]', 'text-[36px]', 'text-[30px]'],
    headline: 'mt-2 text-[17px]',
    stack: 'px-5',
    fold: 'h-[56px]',
    tab: 'h-11 px-5 text-[16px] max-w-[45%]',
    body: 'top-[43px] h-[56px]',
    under: 'h-[43px]',
    paneTop: 'pt-[43px]',
    pane: 'px-5 pt-8 pb-10',
    item: 'px-5',
    paneGrid: 'grid gap-10 lg:grid-cols-[1fr_1.4fr]',
    thumbs: 'grid-cols-4 h-40',
    bio: 'text-[17px] leading-[1.5]',
    posts: 4,
  },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];

// Room for the corner avatar; zoom scales its inset with its box, so it stays centred on the edge
const clearAvatar = (s: Size, portrait: Portrait): CSSProperties => {
  const [start, width, gap, below] = s.clear;
  const zoom = portraitZoom(portrait.size);
  return {
    paddingInlineStart: (start + width) * zoom + gap,
    minHeight: (width * zoom) / 2 + below,
  };
};

const rgb = (hex: string) => parseColour(hex).slice(0, 3) as Rgb;

// A folder's colour and the most readable of the palette's inks on it
const folderStyle = (design: CardDesign, depth: number): CSSProperties => {
  const { accent, surface, surfaceInk, ink, ground } = design.palette;
  const fill = mix(
    flatten(surface, rgb(ground)),
    rgb(accent),
    TINTS[depth < TINTS.length ? depth : 2 + (depth % 2)]
  );
  const text = [surfaceInk, ink, '#000000', '#FFFFFF'].find((c) => contrast(rgb(c), fill) >= 4.5);
  return { background: toHex(fill), color: text ?? surfaceInk };
};

const Folder = ({
  design,
  line,
  depth,
  z,
  s,
}: {
  design: CardDesign;
  line: NumberedEntry;
  depth: number;
  z: number;
  s: Size;
}) => {
  const style = folderStyle(design, depth);
  const { entry } = line;
  if ('kind' in entry)
    return (
      <li
        className={`relative rounded-t-[14px] pb-3 pt-2 ${s.item}`}
        style={
          {
            ...style,
            zIndex: z,
            '--card-ink': style.color,
            '--card-muted': style.color,
            '--card-text-plate': 'transparent',
            '--card-text-pad': '0px',
          } as CSSProperties
        }
      >
        <CardItemText item={entry} design={design} />
        {/* Fills in beside the next folder's tab, as a link folder's body does */}
        <i
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 top-full ${s.under}`}
          style={style}
        />
      </li>
    );
  const cls = `absolute top-0 flex items-center gap-2 rounded-t-xl font-semibold ${PRESS} hover:brightness-95 before:absolute before:inset-x-0 before:-inset-y-1.5 ${CARD_FOCUS} ${s.tab}`;
  const offset = (z - 1) % OFFSETS.length;
  const tabStyle = { ...style, insetInlineStart: OFFSETS[offset] };
  return (
    <li className={`relative ${s.fold}`} style={{ zIndex: z }}>
      <i
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 ${offset === 0 ? 'rounded-se-[14px]' : 'rounded-t-[14px]'} shadow-[0_-1px_0_color-mix(in_srgb,var(--card-ink)_10%,transparent)] ${s.body}`}
        style={style}
      />
      <EntryLink line={entry} className={cls} style={tabStyle}>
        <span dir="auto" className="truncate">
          {entry.text}
        </span>
        {entry.internal ? null : <CardArrow className="h-3.5 w-3.5 opacity-60" />}
      </EntryLink>
    </li>
  );
};

export const TabsStack = ({ design, data, size }: LayoutProps & { size: keyof typeof SIZES }) => {
  const s = SIZES[size];
  const page = size === 'page';
  const name = ownerName(data);
  const headline = data.headline?.trim();
  const banner = headerImage(design, data);
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const lines = numberedEntries(design, data);
  const thumbs = showsPosts(design, page) && imagePosts(data, 1).length > 0;
  const who = (
    <div className="min-w-0">
      <CardName
        design={design}
        data={data}
        inline
        className={`font-bold leading-[1.05] tracking-[-0.02em] ${nameStep(name, s.name)}`}
      />
      {headline ? (
        <p dir="auto" className={`text-[color:var(--card-muted)] ${s.headline}`}>
          <span className={CARD_TEXT_PLATE}>{headline}</span>
        </p>
      ) : null}
    </div>
  );
  return (
    <div
      className={`flex flex-col text-[color:var(--card-ink)] ${page ? 'mx-auto w-full max-w-[1160px] flex-1' : 'min-h-[inherit]'}`}
    >
      {banner ? (
        <>
          <CardBanner
            design={design}
            data={data}
            image={banner}
            className={`flex-none ${s.banner}`}
          />
          <div className={`relative ${s.who}`} style={image ? clearAvatar(s, portrait) : undefined}>
            {image ? (
              <CornerPortrait portrait={portrait} image={image} alt={name} className={s.avatar} />
            ) : null}
            <div className="pt-3">{who}</div>
          </div>
        </>
      ) : (
        <div className={`flex items-center gap-4 pt-6 ${s.who}`}>
          {image ? (
            <CardPortrait portrait={portrait} image={image} alt={name} className={s.avatarAlone} />
          ) : null}
          {who}
        </div>
      )}
      <ol className={`flex flex-1 flex-col ${s.stack}`}>
        {lines.map((line, i) => (
          <Folder
            key={line.entry.id}
            design={design}
            line={line}
            depth={lines.length - 1 - i}
            z={i + 1}
            s={s}
          />
        ))}
        <li
          className={`relative flex flex-1 flex-col ${s.paneTop}`}
          style={{ zIndex: lines.length + 1 }}
        >
          <span
            className={`absolute end-0 top-0 flex max-w-[60%] items-center rounded-t-xl bg-[var(--card-surface)] font-[family-name:var(--card-label)] text-[color:var(--card-surface-ink)] ${s.tab}`}
          >
            <span className="truncate">
              <BreakAtDots text={data.odinId} />
            </span>
          </span>
          <div
            className={`flex-1 rounded-ss-[14px] bg-[var(--card-surface)] text-[color:var(--card-surface-ink)] shadow-[0_-1px_0_color-mix(in_srgb,var(--card-ink)_10%,transparent)] ${ON_SURFACE} ${s.pane}`}
          >
            <div className={thumbs ? s.paneGrid : ''}>
              <div className="min-w-0">
                <CardBio data={data} className={`text-[color:var(--card-muted)] ${s.bio}`} />
                {design.socials === 'glyphs' ? (
                  <SocialTiles
                    socials={data.socials}
                    className="mt-3 flex-wrap"
                    tile="rounded-full border border-[color:color-mix(in_srgb,var(--card-surface-ink)_24%,transparent)] hover:bg-[color:color-mix(in_srgb,var(--card-surface-ink)_8%,transparent)]"
                  />
                ) : (
                  <CardSocials variant={design.socials} data={data} className="mt-3" />
                )}
              </div>
              {thumbs ? (
                <PostThumbs
                  data={data}
                  count={s.posts}
                  className={s.thumbs}
                  item="h-full rounded-xl"
                />
              ) : null}
            </div>
          </div>
        </li>
      </ol>
    </div>
  );
};
