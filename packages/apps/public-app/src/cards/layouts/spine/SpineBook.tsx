import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import {
  CARD_FOCUS,
  CARD_TEXT_PLATE,
  type CardDesign,
  type FontId,
  type LayoutProps,
} from '../../CardDesign';
import type { CardData } from '../../useCardData';
import { CardItemText } from '../../parts/Blocks';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName, shownName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage } from '../../parts/Header';
import { CardSocials, SocialTiles } from '../../parts/Socials';
import { CardArrow } from '../../parts/Arrow';
import { EntryLink, numberedEntries, type NumberedLine } from '../../parts/numbered';
import { PostThumbs, showsPosts } from '../../parts/PostThumbs';

const PRESS = 'transition-colors duration-150 motion-reduce:transition-none';
const RULE = 'border-[color:color-mix(in_srgb,var(--card-ink)_16%,transparent)]';

// On the card, one link (and the feed) leaves room, so the posts grow into a larger grid
const ROOMY = { posts: 'mt-6 grid-cols-2', count: 4 };

const SIZES = {
  card: {
    grid: 'grid-cols-[88px_1fr]',
    spine: 'gap-5 px-2 py-5',
    avatar: 'h-[58px] w-[58px]',
    // Sized to the spine's height: the longest line's letters share it, up to the cap
    name: 'text-[min(46px,calc(100cqh/var(--letters)),calc(100cqw/var(--lines)))]',
    main: 'px-5 pt-5 pb-5',
    banner: 'h-[200px] rounded-[18px]',
    handle: 'mt-4 text-[11px]',
    headline: 'mt-1.5 text-[25px]',
    headlineAlone: 'mt-1.5 text-[32px]',
    bio: 'mt-2 text-[12.5px] leading-[1.45]',
    body: '',
    links: 'mt-4',
    link: 'py-3 text-[17px]',
    posts: 'mt-6 grid-cols-3',
    count: 3,
    split: 14,
  },
  page: {
    grid: 'grid-cols-[152px_1fr]',
    spine: 'gap-8 px-4 py-10',
    avatar: 'h-24 w-24',
    name: 'text-[min(96px,calc(100cqh/var(--letters)),calc(100cqw/var(--lines)))]',
    main: 'px-10 pt-20 pb-16',
    banner: 'h-[320px] rounded-[28px]',
    handle: 'mt-8 text-[13px]',
    headline: 'mt-2 text-[44px]',
    headlineAlone: 'mt-2 text-[52px]',
    bio: 'mt-3 max-w-[60ch] text-[17px] leading-[1.5]',
    body: 'grid gap-12 lg:grid-cols-[1fr_340px]',
    links: 'mt-8',
    link: 'py-4 text-[24px]',
    posts: 'mt-8 grid-cols-2 content-start lg:mt-10',
    count: 4,
    split: 16,
  },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];

// A capital's advance in each display face, in em, so the name's length can be known without measuring
const LETTER_WIDTH: Record<FontId, number> = {
  montserrat: 0.74,
  'montserrat-alt': 0.78,
  newsreader: 0.66,
  caveat: 0.5,
  'archivo-black': 0.86,
  'space-mono': 0.62,
};

// More glyphs than this would squeeze the name off the spine, so they move beside the bio
const SPINE_TILES = 4;
const spineTiles = (design: CardDesign, data: CardData) =>
  design.socials === 'glyphs' && data.socials.length <= SPINE_TILES;

// The size above is an estimate from letter counts; wide glyphs, plates or a WebView's text zoom can run
// past it, so shrink the name to the length it really has. Runs after CardName's own width fit.
const fitLength = (box: HTMLElement) => {
  const name = box.firstElementChild as HTMLElement | null;
  if (!name) return;
  name.style.fontSize = '';
  const room = box.clientHeight;
  const length = name.offsetHeight;
  if (room && length > room)
    name.style.fontSize = `${(parseFloat(getComputedStyle(name).fontSize) * room) / length}px`;
};

const Spine = ({ design, data, s }: LayoutProps & { s: Size }) => {
  const name = Array.from(shownName(data));
  // Past the split the first and last names stand in two vertical lines
  const split = name.length > s.split && Boolean(data.firstName && data.surName);
  const letters = split
    ? Math.max(Array.from(data.firstName ?? '').length, Array.from(data.surName ?? '').length)
    : name.length;
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const nameBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = nameBox.current;
    if (!box) return;
    let live = true;
    const fit = () => live && fitLength(box);
    fit();
    document.fonts.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => {
      live = false;
      window.removeEventListener('resize', fit);
    };
  }, [letters, split, design.type.display]);
  return (
    <aside className="bg-[var(--card-accent)] text-[color:var(--card-on-accent)] [--card-text-pad:0px] [--card-text-plate:transparent]">
      {/* The focus ring reads the accent, which is this column's own colour */}
      <div
        className={`flex h-full flex-col items-center [--card-accent:var(--card-on-accent)] ${s.spine}`}
      >
        {image ? (
          <CardPortrait
            portrait={{ ...portrait, ring: portrait.ring ?? 3 }}
            image={image}
            alt={shownName(data)}
            className={`flex-none ${s.avatar}`}
          />
        ) : null}
        <div
          ref={nameBox}
          className="flex min-h-0 w-full flex-1 justify-center overflow-hidden [container-type:size]"
          style={
            {
              '--letters': letters * LETTER_WIDTH[design.type.display],
              '--lines': split ? 1.9 : 0.95,
            } as CSSProperties
          }
        >
          <CardName
            design={design}
            data={data}
            inline={!split}
            className={`rotate-180 whitespace-nowrap font-bold leading-[0.9] tracking-[-0.02em] [text-orientation:sideways] [writing-mode:vertical-rl] ${s.name}`}
          />
        </div>
        {spineTiles(design, data) ? (
          <SocialTiles
            socials={data.socials}
            className="flex-col"
            tile="rounded-full border-[1.5px] border-current hover:bg-[color:color-mix(in_srgb,var(--card-on-accent)_14%,transparent)]"
          />
        ) : null}
      </div>
    </aside>
  );
};

const SpineLink = ({ line, className }: { line: NumberedLine; className: string }) => (
  <EntryLink
    line={line}
    className={`flex min-h-11 items-center justify-between gap-3 font-[family-name:var(--card-display)] font-semibold leading-[1.2] tracking-[-0.01em] ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS} ${className}`}
  >
    <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
      <span className={CARD_TEXT_PLATE}>{line.text}</span>
    </span>
    {line.internal ? null : (
      <CardArrow className="h-4 w-4 flex-none text-[color:var(--card-accent)]" />
    )}
  </EntryLink>
);

export const SpineBook = ({ design, data, size }: LayoutProps & { size: keyof typeof SIZES }) => {
  const s = SIZES[size];
  const page = size === 'page';
  const banner = headerImage(design, data);
  const headline = data.headline?.trim();
  const lines = numberedEntries(design, data);
  const roomy = !page && lines.length <= 2;
  return (
    <div
      className={`grid text-[color:var(--card-ink)] ${page ? 'flex-1' : 'min-h-[inherit]'} ${s.grid}`}
    >
      <Spine design={design} data={data} s={s} />
      <main className={`flex min-w-0 flex-col ${s.main}`}>
        {banner ? (
          <CardBanner
            design={design}
            data={data}
            image={banner}
            className={`flex-none ${s.banner}`}
          />
        ) : null}
        <p
          className={`font-[family-name:var(--card-label)] text-[color:var(--card-muted)] ${s.handle}`}
        >
          <span className={CARD_TEXT_PLATE}>
            <BreakAtDots text={data.odinId} />
          </span>
        </p>
        {headline ? (
          <p
            dir="auto"
            className={`font-medium leading-[1.08] tracking-[-0.01em] [overflow-wrap:anywhere] ${banner ? s.headline : s.headlineAlone}`}
          >
            <span className={CARD_TEXT_PLATE}>{headline}</span>
          </p>
        ) : null}
        <CardBio data={data} className={`text-[color:var(--card-muted)] ${s.bio}`} />
        {spineTiles(design, data) ? null : (
          <CardSocials variant={design.socials} data={data} className="mt-4" />
        )}
        <div className={`flex flex-1 flex-col ${s.body}`}>
          {lines.length ? (
            <ul className={`border-t ${RULE} ${s.links}`}>
              {lines.map(({ entry }) => (
                <li key={entry.id} className={`border-b ${RULE}`}>
                  {'kind' in entry ? (
                    <div className="py-3">
                      <CardItemText item={entry} design={design} />
                    </div>
                  ) : (
                    <SpineLink line={entry} className={s.link} />
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {showsPosts(design, page) ? (
            <div className={page ? '' : 'mt-auto'}>
              <PostThumbs
                data={data}
                count={roomy ? ROOMY.count : s.count}
                className={roomy ? ROOMY.posts : s.posts}
                item="aspect-square rounded-lg"
              />
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
};
