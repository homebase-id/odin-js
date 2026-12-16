import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS, type LayoutProps } from '../../CardDesign';
import { isCardItem, ownerName, type CardData } from '../../useCardData';
import { CardItemText, hasBlockContent, isDrawnEntry, isUsableLink } from '../../parts/Blocks';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage } from '../../parts/Header';
import { CardSocials, socialLabel } from '../../parts/Socials';
import { CardImg } from '../../parts/CardImg';
import { formatPostDate, POSTS_HREF, postDate } from '../../parts/posts';

const LABEL = 'font-[family-name:var(--card-label)] uppercase tracking-[0.12em]';
const RULE = 'border-[color:color-mix(in_srgb,var(--card-ink)_20%,transparent)]';
const PRESS = 'transition-colors duration-150 motion-reduce:transition-none';
const LINE = `grid min-h-11 grid-cols-[28px_1fr] items-baseline content-center border-b ${RULE} ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS}`;

const SIZES = {
  card: {
    pad: 'px-[18px] pt-[18px] pb-6',
    mast: 'text-[10px] py-2',
    name: 'mt-3.5 text-[82px]',
    body: 'mt-4 grid grid-cols-[1fr_150px] gap-4',
    bodyAlone: 'mt-4',
    strap: 'text-[21px] leading-[1.08]',
    bio: 'mt-2 text-[12px] leading-[1.45]',
    line: 'py-2 text-[17px] leading-[1.15]',
    lone: 'py-3 text-[24px] leading-[1.1]',
    arch: 'h-[262px] rounded-t-[75px] rounded-b-md',
    avatar: 'h-[58px] w-[58px] -start-3.5 -bottom-3.5',
    more: 'mt-3 grid-cols-2 gap-x-4',
    beside: 5,
  },
  page: {
    pad: 'mx-auto max-w-[1200px] px-12 pt-8 pb-20',
    mast: 'text-[12px] py-2.5',
    name: 'mt-6 text-[232px]',
    body: 'mt-10 grid grid-cols-[1fr_1.1fr_360px] gap-12',
    bodyAlone: 'mt-10 grid grid-cols-2 gap-12',
    strap: 'text-[36px] leading-[1.08]',
    bio: 'mt-4 text-[16px] leading-[1.55]',
    line: 'py-3 text-[24px] leading-[1.15]',
    lone: 'py-4 text-[34px] leading-[1.1]',
    arch: 'h-[520px] rounded-t-[180px] rounded-b-lg',
    avatar: 'h-24 w-24 -start-6 -bottom-6',
    more: 'mt-6 grid-cols-3 gap-x-8',
    beside: 8,
  },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];

// The banner in an arched frame, the portrait set into its corner; with no banner the portrait fills it
const Arch = ({ design, data, s }: LayoutProps & { s: Size }) => {
  const banner = headerImage(design, data);
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  if (!banner)
    return image ? (
      <div className={`relative overflow-hidden ${s.arch}`}>
        <CardImg image={image} alt={ownerName(data)} className="absolute inset-0 h-full w-full" />
      </div>
    ) : null;
  return (
    <div className="relative">
      <CardBanner design={design} data={data} image={banner} className={s.arch} />
      {portrait && image ? (
        <div className={`absolute ${s.avatar}`}>
          <CardPortrait
            portrait={{ ...portrait, ring: portrait.ring ?? 4 }}
            image={image}
            alt={ownerName(data)}
            className="h-full w-full"
          />
        </div>
      ) : null}
    </div>
  );
};

type Line = { id: string; node: ReactNode };

// The links as numbered cover lines, the feed among them where its block sits
const coverLines = (design: LayoutProps['design'], data: CardData, s: Size): Line[] => {
  const links = data.links.filter(isUsableLink);
  const drawn = design.blocks.filter(
    (block) => block.kind !== 'posts' && hasBlockContent(block.kind, data)
  );
  const lone = links.length + (drawn.some((b) => b.kind === 'moments') ? 1 : 0) === 1;
  let n = 0;
  const line = (id: string, text: string, href: string, internal: boolean): Line => {
    n += 1;
    const inner = (
      <>
        <span className={`${LABEL} text-[10px] font-bold text-[color:var(--card-accent)]`}>
          {String(n).padStart(2, '0')}
        </span>
        <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
          {text}
        </span>
      </>
    );
    const cls = `${LINE} ${lone ? s.lone : s.line}`;
    return {
      id,
      node: internal ? (
        <Link to={href} className={cls}>
          {inner}
        </Link>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
          {inner}
        </a>
      ),
    };
  };
  return drawn.flatMap((block) =>
    block.kind === 'moments'
      ? [line('feed', t('Feed'), POSTS_HREF, true)]
      : data.links
          .filter(isDrawnEntry)
          .map((entry) =>
            isCardItem(entry)
              ? { id: entry.id, node: <CardItemText item={entry} design={design} /> }
              : line(entry.id, entry.text, entry.target, false)
          )
  );
};

const Lines = ({ lines, className }: { lines: Line[]; className?: string }) =>
  lines.length ? (
    <ol className={`border-t ${RULE} ${className ?? ''}`}>
      {lines.map((l) => (
        <li key={l.id}>{l.node}</li>
      ))}
    </ol>
  ) : null;

const Socials = ({ design, data, page }: LayoutProps & { page: boolean }) => {
  if (design.socials !== 'glyphs')
    return <CardSocials variant={design.socials} data={data} className="justify-end" />;
  return data.socials.length ? (
    <ul className={`flex gap-2 ${page ? 'flex-row' : 'flex-col'}`}>
      {data.socials.map((social) => {
        const Icon = social.icon;
        return (
          <li key={social.link}>
            <a
              href={social.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={socialLabel(social)}
              className={`flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[color:var(--card-ink)] ${PRESS} hover:bg-[color:color-mix(in_srgb,var(--card-ink)_8%,transparent)] ${CARD_FOCUS}`}
            >
              <Icon className="h-4 w-4" />
            </a>
          </li>
        );
      })}
    </ul>
  ) : null;
};

// The posts as the issue's contents: thumbnails on the card, titled on the page
const Inside = ({ data, page }: { data: CardData; page: boolean }) => {
  const posts = page ? data.posts.slice(0, 4) : data.posts.filter((p) => p.image).slice(0, 3);
  if (!posts.length) return null;
  return (
    <div className="min-w-0 flex-1">
      <Link
        to={POSTS_HREF}
        className={`${LABEL} mb-2 inline-block text-[10px] font-bold ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS}`}
      >
        {t('Inside')}
      </Link>
      <ul className={`grid gap-1.5 ${page ? 'grid-cols-4 gap-6' : 'grid-cols-3'}`}>
        {posts.map((post) => {
          const date = postDate(post);
          return (
            <li key={post.id}>
              <Link
                to={post.href}
                aria-label={page ? undefined : post.title || t('Untitled')}
                className={`group block ${CARD_FOCUS}`}
              >
                <span className="relative block aspect-[4/5] overflow-hidden rounded-[3px] bg-[color:color-mix(in_srgb,var(--card-accent)_20%,var(--card-ground))]">
                  {post.image ? (
                    <CardImg image={post.image} alt="" className="absolute inset-0 h-full w-full" />
                  ) : null}
                </span>
                {page ? (
                  <>
                    {Number.isNaN(date.getTime()) ? null : (
                      <time
                        dateTime={date.toISOString()}
                        className={`${LABEL} mt-3 block text-[11px] text-[color:var(--card-muted)]`}
                      >
                        {formatPostDate(date)}
                      </time>
                    )}
                    <span
                      dir="auto"
                      className={`mt-1 line-clamp-2 block text-[20px] leading-snug ${PRESS} group-hover:text-[color:var(--card-accent)]`}
                    >
                      {post.title || t('Untitled')}
                    </span>
                  </>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export const CoverSpread = ({ design, data, size }: LayoutProps & { size: keyof typeof SIZES }) => {
  const s = SIZES[size];
  const page = size === 'page';
  const headline = data.headline?.trim();
  const lines = coverLines(design, data, s);
  const [portrait] = design.portraits;
  const hasArch = !!(headerImage(design, data) || (portrait && portraitImage(portrait, data)));
  const beside = hasArch ? lines.slice(0, s.beside) : lines;
  const more = hasArch ? lines.slice(s.beside) : [];
  const about = (
    <div className="min-w-0">
      {headline ? (
        <p dir="auto" className={`italic [overflow-wrap:anywhere] ${s.strap}`}>
          {headline}
        </p>
      ) : null}
      <CardBio data={data} className={`${s.bio} text-[color:var(--card-muted)]`} />
    </div>
  );
  return (
    <div className={`text-[color:var(--card-ink)] ${s.pad}`}>
      <p
        className={`${LABEL} border-y ${RULE} border-t-2 border-t-[color:var(--card-ink)] ${s.mast}`}
      >
        <BreakAtDots text={data.odinId} />
      </p>
      <CardName
        design={design}
        data={data}
        className={`leading-[0.8] tracking-[-0.035em] [&>span+span]:mt-1.5 [&>span+span]:text-[0.78em] [&>span+span]:text-[color:var(--card-accent)] ${s.name}`}
      />
      <div className={hasArch ? s.body : s.bodyAlone}>
        <div className="min-w-0">
          {page ? null : about}
          <Lines lines={beside} className={page ? '' : 'mt-3'} />
        </div>
        {page ? <div className="order-first">{about}</div> : null}
        {hasArch ? <Arch design={design} data={data} s={s} /> : null}
      </div>
      <Lines lines={more} className={`grid ${s.more}`} />
      <div className="mt-7 flex items-end justify-between gap-4">
        <Inside data={data} page={page} />
        <Socials design={design} data={data} page={page} />
      </div>
    </div>
  );
};
