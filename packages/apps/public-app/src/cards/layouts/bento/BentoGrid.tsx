import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS, type LayoutProps } from '../../CardDesign';
import { isCardItem, ownerName, type CardData, type CardLink } from '../../useCardData';
import { CardItemText, featuredLink, hasBlockContent, isDrawnEntry } from '../../parts/Blocks';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage, nameStep } from '../../parts/Header';
import { socialHandles } from '../../parts/Socials';
import { hostName, socialLabel } from '../../parts/socialLabel';
import { CardArrow } from '../../parts/Arrow';
import { plan, type Entry, type Tile } from './plan';
import { CardImg } from '../../parts/CardImg';
import { formatPostDate, POSTS_HREF, postDate } from '../../parts/posts';

// The button corners, capped: a pill radius would turn a two-row tile into a circle
const TILE = 'relative min-w-0 overflow-hidden rounded-[min(var(--card-button-radius,20px),28px)]';
const SURFACE = `${TILE} bg-[var(--card-surface)] text-[color:var(--card-surface-ink)]`;
const SOFT_INK = 'text-[color:color-mix(in_srgb,var(--card-surface-ink)_68%,var(--card-surface))]';
// Over the owner's button colour, muted text takes the button's muted ink
const LINK_SOFT_INK =
  'text-[color:var(--card-button-muted,color-mix(in_srgb,var(--card-surface-ink)_68%,var(--card-surface)))]';
const BUTTON = `${TILE} flex transition-colors duration-150 motion-reduce:transition-none ${CARD_FOCUS}`;
const LINK = `${BUTTON} bg-[var(--card-button-bg,var(--card-surface))] text-[color:var(--card-button-ink,var(--card-surface-ink))] [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_0_#0000)] hover:bg-[var(--card-button-hover,color-mix(in_srgb,var(--card-accent)_8%,var(--card-surface)))]`;
const HERO = `${BUTTON} bg-[var(--card-accent)] text-[color:var(--card-on-accent)] [box-shadow:var(--card-button-shadow,0_0_#0000)] hover:bg-[color:color-mix(in_srgb,var(--card-on-accent)_12%,var(--card-accent))]`;

const SIZES = {
  card: {
    grid: 'grid-cols-4 auto-rows-[minmax(86px,auto)] gap-2',
    stack: 'gap-2',
    rows: 'grid-rows-[repeat(2,minmax(86px,auto))]',
    cols: 4,
    pad: 'p-3.5',
    banner: 'col-span-2 row-span-2',
    identity: 'col-span-2 row-span-2',
    identityAlone: 'col-span-4 row-span-2',
    avatar: 'h-11 w-11',
    avatarAlone: 'h-16 w-16',
    name: ['text-[22px]', 'text-[20px]', 'text-[18px]'],
    handle: 'text-[12px]',
    beside: 'gap-2',
    headline: 'text-[15px] leading-5',
    bio: 'mt-1 text-[12.5px] leading-[1.4]',
    heroText: 'text-[22px]',
    heroArrow: 'h-[22px] w-[22px]',
    arrow: 'end-3.5 top-3.5',
    linkText: 'text-[14px]',
    item: 'px-1',
    glyph: 'h-6 w-6',
  },
  page: {
    grid: 'grid-cols-8 auto-rows-[minmax(104px,auto)] gap-3',
    stack: 'gap-3',
    rows: 'grid-rows-[repeat(2,minmax(104px,auto))]',
    cols: 8,
    pad: 'p-5',
    banner: 'col-span-5 row-span-3',
    identity: 'col-span-3 row-span-3',
    identityAlone: 'col-span-8 row-span-2',
    avatar: 'h-[72px] w-[72px]',
    avatarAlone: 'h-24 w-24',
    name: ['text-[38px]', 'text-[32px]', 'text-[26px]'],
    handle: 'text-[14px]',
    beside: 'gap-3',
    headline: 'text-[20px] leading-7',
    bio: 'mt-2 text-[15px] leading-6',
    heroText: 'text-[26px]',
    heroArrow: 'h-7 w-7',
    arrow: 'end-5 top-5',
    linkText: 'text-[16px]',
    item: 'px-1',
    glyph: 'h-7 w-7',
  },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];
// Written out whole so Tailwind finds them
const COLS = [
  '',
  'col-span-1',
  'col-span-2',
  'col-span-3',
  'col-span-4',
  'col-span-5',
  'col-span-6',
  'col-span-7',
  'col-span-8',
];

// Written out whole so Tailwind finds them; the hero's neighbours take 2 or 6 columns
const GRID_COLS = ['', '', 'grid-cols-2', '', '', '', 'grid-cols-6', '', ''];

const Identity = ({ design, data, s, alone }: LayoutProps & { s: Size; alone: boolean }) => {
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const name = ownerName(data);
  return (
    <div
      title={name}
      className={`${SURFACE} ${s.pad} flex flex-col justify-between gap-3 ${alone ? s.identityAlone : s.identity}`}
    >
      {portrait && image ? (
        <CardPortrait
          portrait={portrait}
          image={image}
          alt={name}
          className={`flex-shrink-0 ${alone ? s.avatarAlone : s.avatar}`}
        />
      ) : null}
      <div className="min-w-0">
        <CardName
          design={design}
          data={data}
          inline
          className={`line-clamp-3 font-bold leading-[1.02] tracking-[-0.02em] [overflow-wrap:anywhere] ${nameStep(name, s.name)}`}
        />
        {name !== data.odinId ? (
          <p className={`mt-2 font-[family-name:var(--card-label)] ${s.handle} ${SOFT_INK}`}>
            <BreakAtDots text={data.odinId} />
          </p>
        ) : null}
      </div>
    </div>
  );
};

const About = ({ data, s, span }: { data: CardData; s: Size; span: string }) => {
  const headline = data.headline?.trim();
  return (
    <div className={`${SURFACE} ${s.pad} flex flex-col justify-center ${span}`}>
      {headline ? (
        <p dir="auto" className={`font-semibold [overflow-wrap:anywhere] ${s.headline}`}>
          {headline}
        </p>
      ) : null}
      <CardBio data={data} className={`${s.bio} ${SOFT_INK}`} />
    </div>
  );
};

const external = { target: '_blank', rel: 'noopener noreferrer' } as const;

const LinkTile = ({
  link,
  hero,
  span,
  s,
}: {
  link: CardLink;
  hero: boolean;
  span: string;
  s: Size;
}) => (
  <a
    href={link.target}
    {...external}
    className={`${hero ? HERO : LINK} ${s.pad} items-end ${span} ${hero ? s.heroText : s.linkText}`}
  >
    <span
      dir="auto"
      className={`line-clamp-3 min-w-0 pe-6 leading-[1.15] [overflow-wrap:anywhere] ${
        hero ? 'font-[family-name:var(--card-display)] font-bold' : 'font-semibold'
      }`}
    >
      {link.text}
    </span>
    <CardArrow className={`absolute ${s.arrow} ${hero ? s.heroArrow : 'h-4 w-4 opacity-60'}`} />
  </a>
);

const Socials = ({ design, data, s, widths }: LayoutProps & { s: Size; widths: number[] }) => {
  const { socials } = data;
  if (design.socials === 'handles')
    return (
      <p className={`${SURFACE} ${s.pad} ${COLS[widths[0]]} flex items-center ${SOFT_INK}`}>
        <span className="[overflow-wrap:anywhere]">{socialHandles(socials)}</span>
      </p>
    );
  if (design.socials === 'bar')
    return (
      <ul className={`${SURFACE} ${COLS[widths[0]]} flex flex-wrap items-center gap-1 p-2`}>
        {socials.map((social) => {
          const Icon = social.icon;
          return (
            <li key={social.link}>
              <a
                href={social.link}
                {...external}
                aria-label={socialLabel(social)}
                className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-150 hover:bg-[color:color-mix(in_srgb,var(--card-surface-ink)_8%,transparent)] motion-reduce:transition-none ${CARD_FOCUS}`}
              >
                <Icon className="h-5 w-5" />
              </a>
            </li>
          );
        })}
      </ul>
    );
  const named = design.socials === 'wordmark';
  return (
    <>
      {socials.map((social, i) => {
        const Icon = social.icon;
        return (
          <a
            key={social.link}
            href={social.link}
            {...external}
            aria-label={named ? undefined : socialLabel(social)}
            className={`${LINK} items-center justify-center gap-2.5 font-semibold capitalize ${COLS[widths[i]]}`}
          >
            <Icon className={s.glyph} />
            {named ? <span>{hostName(social.link)}</span> : null}
          </a>
        );
      })}
    </>
  );
};

const FeedTile = ({ span, s }: { span: string; s: Size }) => (
  <Link to={POSTS_HREF} className={`${LINK} ${s.pad} ${s.linkText} items-end ${span}`}>
    <span className="font-semibold">{t('Feed')}</span>
  </Link>
);

const Thumbs = ({ data }: { data: CardData }) => {
  const posts = data.posts.filter((post) => post.image).slice(0, 3);
  if (!posts.length) return null;
  return (
    <ul className={`${SURFACE} col-span-4 grid grid-cols-3 gap-1.5 p-2.5`}>
      {posts.map((post) => (
        <li key={post.id}>
          <Link
            to={post.href}
            aria-label={post.title || t('Untitled')}
            className={`block ${CARD_FOCUS}`}
          >
            <CardImg
              image={post.image!}
              alt=""
              className="h-[92px] w-full rounded-[calc(var(--card-button-radius,20px)*0.6)]"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
};

const PostTiles = ({ data }: { data: CardData }) => (
  <ul className="grid grid-cols-4 gap-3">
    {data.posts.slice(0, 4).map((post) => {
      const date = postDate(post);
      return (
        <li key={post.id}>
          <Link to={post.href} className={`${LINK} h-[340px] flex-col`}>
            <span className="relative block flex-1 bg-[color:color-mix(in_srgb,var(--card-accent)_24%,var(--card-surface))]">
              {post.image ? (
                <CardImg image={post.image} alt="" className="absolute inset-0 h-full w-full" />
              ) : null}
            </span>
            <span className="block p-4">
              {Number.isNaN(date.getTime()) ? null : (
                <time
                  dateTime={date.toISOString()}
                  className={`block text-[13px] ${LINK_SOFT_INK}`}
                >
                  {formatPostDate(date)}
                </time>
              )}
              <span
                dir="auto"
                className="mt-1 line-clamp-2 block text-[16px] font-semibold leading-snug"
              >
                {post.title || t('Untitled')}
              </span>
            </span>
          </Link>
        </li>
      );
    })}
  </ul>
);

// One tile for the bar and the handles; glyph squares take a column, wordmarks two
const socialWidths = (design: LayoutProps['design'], data: CardData) =>
  !data.socials.length || (design.socials === 'handles' && !socialHandles(data.socials))
    ? []
    : design.socials === 'glyphs' || design.socials === 'wordmark'
      ? data.socials.map(() => (design.socials === 'glyphs' ? 1 : 2))
      : [4];

// Bands, not one dense grid, so tiles keep the order they were written in
export const BentoGrid = ({
  design,
  data,
  size,
  className,
}: LayoutProps & { size: keyof typeof SIZES; className?: string }) => {
  const s = SIZES[size];
  const banner = headerImage(design, data);
  const hero = featuredLink(data.links);
  const hasAbout = !!(data.headline?.trim() || data.bio?.trim());
  const drawn = design.blocks.filter((block) => hasBlockContent(block.kind, data));
  const entries = drawn.flatMap((block): Entry[] =>
    block.kind === 'moments'
      ? ['feed']
      : block.kind === 'links'
        ? data.links.filter(isDrawnEntry)
        : []
  );
  // On the page the About sits beside the hero, only when the hero comes straight after it
  const sideAbout = size === 'page' && hasAbout && !!hero && entries[0] === hero;
  const bands = plan({
    entries,
    hero,
    socials: socialWidths(design, data),
    cols: s.cols,
    room: s.cols - 2 - (sideAbout ? 4 : 0),
  });
  const grid = `grid ${s.grid}`;
  const tile = ({ entry, cols }: Tile, rows = '') =>
    entry === 'feed' ? (
      <FeedTile key="feed" span={`${COLS[cols]} ${rows}`} s={s} />
    ) : typeof entry === 'number' || isCardItem(entry) ? null : (
      <LinkTile key={entry.id} link={entry} hero={false} span={`${COLS[cols]} ${rows}`} s={s} />
    );

  return (
    <div className={`flex flex-col ${s.stack} ${className ?? ''}`}>
      <div className={grid}>
        {banner ? (
          <CardBanner
            design={design}
            data={data}
            image={banner}
            className={`${TILE} ${s.banner}`}
          />
        ) : null}
        <Identity design={design} data={data} s={s} alone={!banner} />
      </div>
      {hasAbout && !sideAbout ? (
        <div className={grid}>
          <About data={data} s={s} span={COLS[s.cols]} />
        </div>
      ) : null}
      {bands.map((band, i) => {
        if (band.kind === 'item')
          return (
            <div key={band.item.id} className={s.item}>
              <CardItemText item={band.item} design={design} />
            </div>
          );
        if (band.kind === 'hero')
          return (
            <div key="hero" className={`${grid} ${s.rows}`}>
              {sideAbout ? <About data={data} s={s} span="col-span-4 row-span-2" /> : null}
              <LinkTile link={band.hero} hero span={`${COLS[band.cols]} row-span-2`} s={s} />
              {band.beside.length ? (
                <div
                  className={`row-span-2 grid grid-rows-2 ${COLS[band.besideCols]} ${GRID_COLS[band.besideCols]} ${s.beside}`}
                >
                  {band.beside.map((t) => tile(t, band.tall ? 'row-span-2' : ''))}
                </div>
              ) : null}
            </div>
          );
        const socials = band.tiles.filter((t) => typeof t.entry === 'number');
        return (
          <div key={i} className={grid}>
            {band.tiles.map((t) => tile(t))}
            {socials.length ? (
              <Socials design={design} data={data} s={s} widths={socials.map((t) => t.cols)} />
            ) : null}
          </div>
        );
      })}
      {size === 'card' && drawn.some((block) => block.kind === 'moments') ? (
        <div className={grid}>
          <Thumbs data={data} />
        </div>
      ) : null}
      {size === 'page' && design.blocks.some((block) => block.kind === 'posts') ? (
        <PostTiles data={data} />
      ) : null}
    </div>
  );
};
