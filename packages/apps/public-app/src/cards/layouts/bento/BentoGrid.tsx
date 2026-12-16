import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS, type LayoutProps } from '../../CardDesign';
import { isCardItem, ownerName, type CardData, type CardLink } from '../../useCardData';
import { CardItemText, hasBlockContent, isDrawnEntry, isUsableLink } from '../../parts/Blocks';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage, nameStep } from '../../parts/Header';
import { hostName } from '../../parts/Socials';
import { CardArrow } from '../../parts/Arrow';
import { CardImg } from '../../parts/CardImg';
import { POSTS_HREF, postDate } from '../../parts/posts';

// The corners are the button corners, so every tile on the grid keeps the one radius
const TILE = 'relative min-w-0 overflow-hidden rounded-[var(--card-button-radius,20px)]';
const SURFACE = `${TILE} bg-[var(--card-surface)] text-[color:var(--card-surface-ink)]`;
const SOFT_INK = 'text-[color:color-mix(in_srgb,var(--card-surface-ink)_68%,var(--card-surface))]';
const PRESS = 'transition-colors duration-150 motion-reduce:transition-none';
const LINK = `${TILE} ${PRESS} flex bg-[var(--card-button-bg,var(--card-surface))] text-[color:var(--card-button-ink,var(--card-surface-ink))] [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_0_#0000)] hover:bg-[var(--card-button-hover,color-mix(in_srgb,var(--card-accent)_8%,var(--card-surface)))] ${CARD_FOCUS}`;
const HERO = `${TILE} ${PRESS} flex bg-[var(--card-accent)] text-[color:var(--card-on-accent)] [box-shadow:var(--card-button-shadow,0_0_#0000)] hover:bg-[color:color-mix(in_srgb,var(--card-on-accent)_12%,var(--card-accent))] ${CARD_FOCUS}`;

const SIZES = {
  card: {
    grid: 'grid-cols-4 auto-rows-[minmax(86px,auto)] gap-2',
    pad: 'p-3.5',
    banner: 'col-span-2 row-span-2',
    identity: 'col-span-2 row-span-2',
    identityAlone: 'col-span-4 row-span-2',
    avatar: 'h-11 w-11',
    avatarAlone: 'h-16 w-16',
    name: ['text-[22px]', 'text-[20px]', 'text-[18px]'],
    handle: 'text-[12px]',
    about: 'col-span-4',
    headline: 'text-[15px] leading-5',
    bio: 'mt-1 text-[12.5px] leading-[1.4]',
    hero: 'col-span-2 row-span-2 text-[22px]',
    heroAlone: 'col-span-4 row-span-2 text-[22px]',
    heroArrow: 'h-[22px] w-[22px]',
    linkText: 'text-[14px]',
    item: 'col-span-4 px-1',
    glyph: 'h-6 w-6',
    posts: 'col-span-4 p-2.5',
    thumb: 'h-[92px] rounded-[calc(var(--card-button-radius,20px)*0.6)]',
  },
  page: {
    grid: 'grid-cols-8 auto-rows-[minmax(104px,auto)] gap-3',
    pad: 'p-5',
    banner: 'col-span-5 row-span-3',
    identity: 'col-span-3 row-span-3',
    identityAlone: 'col-span-8 row-span-2',
    avatar: 'h-[72px] w-[72px]',
    avatarAlone: 'h-24 w-24',
    name: ['text-[38px]', 'text-[32px]', 'text-[26px]'],
    handle: 'text-[14px]',
    about: 'col-span-4 row-span-2',
    headline: 'text-[20px] leading-7',
    bio: 'mt-2 text-[15px] leading-6',
    hero: 'col-span-2 row-span-2 text-[26px]',
    heroAlone: 'col-span-4 row-span-2 text-[26px]',
    heroArrow: 'h-7 w-7',
    linkText: 'text-[16px]',
    item: 'col-span-8 px-1',
    glyph: 'h-7 w-7',
    posts: 'h-[340px]',
    thumb: '',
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
          <p className={`mt-1.5 font-[family-name:var(--card-label)] ${s.handle} ${SOFT_INK}`}>
            <BreakAtDots text={data.odinId} />
          </p>
        ) : null}
      </div>
    </div>
  );
};

const About = ({ data, s }: { data: CardData; s: Size }) => {
  const headline = data.headline?.trim();
  return (
    <div className={`${SURFACE} ${s.pad} flex flex-col justify-center ${s.about}`}>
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
    className={`${hero ? HERO : LINK} ${s.pad} items-end ${span} ${hero ? '' : s.linkText}`}
  >
    <span
      dir="auto"
      className={`line-clamp-3 min-w-0 pe-6 leading-[1.15] [overflow-wrap:anywhere] ${
        hero ? 'font-[family-name:var(--card-display)] font-bold' : 'font-semibold'
      }`}
    >
      {link.text}
    </span>
    <CardArrow
      className={`absolute end-3.5 top-3.5 ${hero ? s.heroArrow : 'h-4 w-4 opacity-60'}`}
    />
  </a>
);

// `grow` widens the last tile by that many half-width columns
const Socials = ({ design, data, s, grow }: LayoutProps & { s: Size; grow: number }) => {
  const { socials } = data;
  if (!socials.length) return null;
  if (design.socials === 'handles') {
    const handles = socials
      .map((social) => (typeof social.children === 'string' ? `@${social.children}` : null))
      .filter(Boolean)
      .join(' · ');
    if (!handles) return null;
    return (
      <p className={`${SURFACE} ${s.pad} ${COLS[4 + 2 * grow]} flex items-center ${SOFT_INK}`}>
        <span className="[overflow-wrap:anywhere]">{handles}</span>
      </p>
    );
  }
  if (design.socials === 'bar')
    return (
      <ul className={`${SURFACE} ${COLS[4 + 2 * grow]} flex flex-wrap items-center gap-1 p-2`}>
        {socials.map((social) => {
          const Icon = social.icon;
          return (
            <li key={social.link}>
              <a
                href={social.link}
                {...external}
                aria-label={social.type || hostName(social.link) || social.link}
                className={`flex h-11 w-11 items-center justify-center rounded-full ${PRESS} hover:bg-[color:color-mix(in_srgb,var(--card-surface-ink)_8%,transparent)] ${CARD_FOCUS}`}
              >
                <Icon className="h-5 w-5" />
              </a>
            </li>
          );
        })}
      </ul>
    );
  const named = design.socials === 'wordmark';
  // An odd one out takes two columns, so a row of squares never leaves a hole
  return (
    <>
      {socials.map((social, i) => {
        const Icon = social.icon;
        const last = i === socials.length - 1;
        const cols = (named || (last && socials.length % 2 === 1) ? 2 : 1) + (last ? 2 * grow : 0);
        return (
          <a
            key={social.link}
            href={social.link}
            {...external}
            aria-label={named ? undefined : social.type || hostName(social.link) || social.link}
            className={`${LINK} items-center justify-center gap-2.5 font-semibold capitalize ${COLS[cols]}`}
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
    <CardArrow className="absolute end-3.5 top-3.5 h-4 w-4 opacity-60" />
  </Link>
);

const Thumbs = ({ data, s }: { data: CardData; s: Size }) => {
  const posts = data.posts.filter((post) => post.image).slice(0, 3);
  if (!posts.length) return null;
  return (
    <ul className={`${SURFACE} ${s.posts} grid grid-cols-3 gap-1.5`}>
      {posts.map((post) => (
        <li key={post.id}>
          <Link
            to={post.href}
            aria-label={post.title || t('Untitled')}
            className={`block ${CARD_FOCUS}`}
          >
            <CardImg image={post.image!} alt="" className={`w-full ${s.thumb}`} />
          </Link>
        </li>
      ))}
    </ul>
  );
};

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

const PostTiles = ({ data, s }: { data: CardData; s: Size }) => (
  <ul className="mt-3 grid grid-cols-4 gap-3">
    {data.posts.slice(0, 4).map((post) => {
      const date = postDate(post);
      return (
        <li key={post.id}>
          <Link to={post.href} className={`${LINK} ${s.posts} flex-col`}>
            <span className="relative block flex-1 bg-[color:color-mix(in_srgb,var(--card-accent)_24%,var(--card-surface))]">
              {post.image ? (
                <CardImg image={post.image} alt="" className="absolute inset-0 h-full w-full" />
              ) : null}
            </span>
            <span className="block p-4">
              {Number.isNaN(date.getTime()) ? null : (
                <time dateTime={date.toISOString()} className={`block text-[13px] ${SOFT_INK}`}>
                  {DATE.format(date)}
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

// Tile areas in half-width columns by one row; a row holds 2 on the card and 4 on the page
const socialUnits = (design: LayoutProps['design'], count: number) =>
  design.socials === 'glyphs' ? Math.ceil(count / 2) : design.socials === 'wordmark' ? count : 2;

// The first link is the accent hero; the rest pair up as half-width tiles. Dense flow fills a gap left
// by a tall tile, and when the tiles don't fill the last row the last ones widen, so no hole is left
export const BentoGrid = ({
  design,
  data,
  size,
  className,
}: LayoutProps & { size: keyof typeof SIZES; className?: string }) => {
  const s = SIZES[size];
  const banner = headerImage(design, data);
  const links = data.links.filter(isUsableLink);
  const [hero] = links;
  const lone = links.length === 1;
  const drawn = design.blocks.filter((block) => hasBlockContent(block.kind, data));
  const halves = drawn.flatMap((block) =>
    block.kind === 'moments'
      ? ['moments']
      : block.kind === 'links'
        ? links.slice(1).map((l) => l.id)
        : []
  );
  const hasAbout = !!(data.headline?.trim() || data.bio?.trim());
  const row = size === 'card' ? 2 : 4;
  const units =
    (hasAbout ? row : 0) +
    (drawn.some((block) => block.kind === 'links') ? (lone ? 4 : 2) : 0) +
    halves.length +
    (data.socials.length ? socialUnits(design, data.socials.length) : 0);
  // Each of the last tiles takes one more half-width column until the row is whole; the last takes what is left
  const growing = halves.length ? halves : ['socials'];
  const grow = new Map<string, number>();
  for (let i = 0; i < (row - (units % row)) % row; i++) {
    const key = growing[Math.max(growing.length - 1 - i, 0)];
    grow.set(key, (grow.get(key) ?? 0) + 1);
  }
  const half = (key: string) => COLS[2 + 2 * (grow.get(key) ?? 0)];

  const blocks: ReactNode[] = drawn.map((block) => {
    if (block.kind === 'moments') return <FeedTile key="moments" span={half('moments')} s={s} />;
    if (block.kind !== 'links') return null;
    return data.links.filter(isDrawnEntry).map((entry) =>
      isCardItem(entry) ? (
        <div key={entry.id} className={s.item}>
          <CardItemText item={entry} design={design} />
        </div>
      ) : (
        <LinkTile
          key={entry.id}
          link={entry}
          hero={entry === hero}
          span={entry === hero ? (lone ? s.heroAlone : s.hero) : half(entry.id)}
          s={s}
        />
      )
    );
  });

  return (
    <>
      <div className={`grid grid-flow-row-dense ${s.grid} ${className ?? ''}`}>
        {banner ? (
          <CardBanner
            design={design}
            data={data}
            image={banner}
            className={`${TILE} ${s.banner}`}
          />
        ) : null}
        <Identity design={design} data={data} s={s} alone={!banner} />
        {hasAbout ? <About data={data} s={s} /> : null}
        {blocks}
        <Socials design={design} data={data} s={s} grow={grow.get('socials') ?? 0} />
        {size === 'card' && drawn.some((block) => block.kind === 'moments') ? (
          <Thumbs data={data} s={s} />
        ) : null}
      </div>
      {size === 'page' && design.blocks.some((block) => block.kind === 'posts') ? (
        <PostTiles data={data} s={s} />
      ) : null}
    </>
  );
};
