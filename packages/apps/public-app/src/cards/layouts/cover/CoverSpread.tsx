import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS, CARD_TEXT_PLATE, type LayoutProps } from '../../CardDesign';
import {
  isCardItem,
  ownerName,
  type CardData,
  type CardItem,
  type CardPhoto,
} from '../../useCardData';
import { CardItemText, drawnBlocks, isDrawnEntry } from '../../parts/Blocks';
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
    pad: 'px-5 pt-5 pb-6',
    mast: 'text-[10px] py-2',
    name: 'mt-4 text-[82px]',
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
    linesTop: 'mt-3',
    socials: 'flex-col',
    inside: 'grid-cols-3 gap-2',
  },
  page: {
    pad: 'mx-auto max-w-[1200px] px-12 pt-8 pb-20',
    mast: 'text-[12px] py-2.5',
    name: 'mt-6 text-[232px]',
    body: 'mt-10 grid grid-cols-[1fr_300px] gap-12 lg:grid-cols-[1fr_1.1fr_360px]',
    bodyAlone: 'mt-10 grid gap-12 lg:grid-cols-2',
    strap: 'text-[36px] leading-[1.08]',
    bio: 'mt-4 text-[16px] leading-[1.55]',
    line: 'py-3 text-[24px] leading-[1.15]',
    lone: 'py-4 text-[34px] leading-[1.1]',
    arch: 'h-[520px] rounded-t-[180px] rounded-b-lg',
    avatar: 'h-24 w-24 -start-6 -bottom-6',
    more: 'mt-6 grid-cols-3 gap-x-8',
    beside: 8,
    linesTop: 'mt-4 lg:mt-0',
    socials: 'flex-row',
    inside: 'grid-cols-4 gap-6',
  },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];

const Arch = ({
  design,
  data,
  banner,
  image,
  s,
}: LayoutProps & { banner: CardPhoto | undefined; image: CardPhoto | undefined; s: Size }) => {
  const [portrait] = design.portraits;
  if (!banner)
    return image ? (
      // The arch frames and sizes the portrait and would clip a tilt, shadow or tape, so only mono applies
      <div className={`relative overflow-hidden ${s.arch}`}>
        <div className="absolute inset-0">
          <CardPortrait
            portrait={{ source: portrait.source, shape: 'square', mono: portrait.mono }}
            image={image}
            alt={ownerName(data)}
            className="h-full w-full"
          />
        </div>
      </div>
    ) : null;
  return (
    <div className="relative">
      <CardBanner design={design} data={data} image={banner} className={s.arch} />
      {image ? (
        // CardPortrait is always relative, so the wrapper places it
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

type Entry = CardItem | { id: string; text: string; href: string; internal: boolean };

const CoverLine = ({
  line,
  n,
  s,
  lone,
}: {
  line: Exclude<Entry, CardItem>;
  n: number;
  s: Size;
  lone: boolean;
}) => {
  const cls = `${LINE} ${lone ? s.lone : s.line}`;
  const inner = (
    <>
      <span
        aria-hidden
        className={`${LABEL} text-[10px] font-bold text-[color:var(--card-accent)]`}
      >
        <span className={CARD_TEXT_PLATE}>{String(n).padStart(2, '0')}</span>
      </span>
      <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
        <span className={CARD_TEXT_PLATE}>{line.text}</span>
      </span>
    </>
  );
  return line.internal ? (
    <Link to={line.href} className={cls}>
      {inner}
    </Link>
  ) : (
    <a href={line.href} target="_blank" rel="noopener noreferrer" className={cls}>
      {inner}
    </a>
  );
};

const coverEntries = (design: LayoutProps['design'], data: CardData): Entry[] =>
  drawnBlocks(design, data).flatMap((block): Entry[] =>
    block.kind === 'moments'
      ? [{ id: 'feed', text: t('Feed'), href: POSTS_HREF, internal: true }]
      : data.links
          .filter(isDrawnEntry)
          .map((entry) =>
            isCardItem(entry)
              ? entry
              : { id: entry.id, text: entry.text, href: entry.target, internal: false }
          )
  );

type Numbered = { entry: Entry; n: number };

const Lines = ({
  lines,
  design,
  s,
  lone,
  className,
}: {
  lines: Numbered[];
  design: LayoutProps['design'];
  s: Size;
  lone: boolean;
  className?: string;
}) =>
  lines.length ? (
    <ul className={`border-t ${RULE} ${className ?? ''}`}>
      {lines.map(({ entry, n }) => (
        <li key={entry.id} className={'kind' in entry ? 'col-span-full' : undefined}>
          {'kind' in entry ? (
            <CardItemText item={entry} design={design} />
          ) : (
            <CoverLine line={entry} n={n} s={s} lone={lone} />
          )}
        </li>
      ))}
    </ul>
  ) : null;

const Socials = ({ design, data, s }: LayoutProps & { s: Size }) => {
  if (design.socials !== 'glyphs')
    return <CardSocials variant={design.socials} data={data} className="ms-auto justify-end" />;
  return data.socials.length ? (
    <ul className={`ms-auto flex gap-2 ${s.socials}`}>
      {data.socials.map((social) => {
        const Icon = social.icon;
        return (
          <li key={social.link}>
            <a
              href={social.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={socialLabel(social)}
              className={`flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[color:var(--card-socials)] bg-[color:var(--card-socials-backing,transparent)] text-[color:var(--card-socials)] ${PRESS} hover:bg-[color:color-mix(in_srgb,var(--card-socials-plate)_14%,var(--card-socials-backing,transparent))] ${CARD_FOCUS}`}
            >
              <Icon className="h-4 w-4" />
            </a>
          </li>
        );
      })}
    </ul>
  ) : null;
};

const Inside = ({ data, s, page }: { data: CardData; s: Size; page: boolean }) => {
  const posts = page ? data.posts.slice(0, 4) : data.posts.filter((p) => p.image).slice(0, 3);
  if (!posts.length) return null;
  return (
    <div className="min-w-0 flex-1">
      <Link
        to={POSTS_HREF}
        className={`${LABEL} mb-2 inline-block text-[10px] font-bold ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS}`}
      >
        <span className={CARD_TEXT_PLATE}>{t('Inside')}</span>
      </Link>
      <ul className={`grid ${s.inside}`}>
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
                        <span className={CARD_TEXT_PLATE}>{formatPostDate(date)}</span>
                      </time>
                    )}
                    <span
                      dir="auto"
                      className={`mt-1 line-clamp-2 block text-[20px] leading-snug ${PRESS} group-hover:text-[color:var(--card-accent)]`}
                    >
                      <span className={CARD_TEXT_PLATE}>{post.title || t('Untitled')}</span>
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
  const banner = headerImage(design, data);
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const hasArch = !!(banner || image);
  let n = 0;
  const lines = coverEntries(design, data).map((entry) => ({
    entry,
    n: 'kind' in entry ? n : ++n,
  }));
  const lone = n === 1;
  // Cut after the last numbered line that fits, so a header is never left without its links
  const cut = hasArch ? lines.findIndex((l) => !('kind' in l.entry) && l.n === s.beside) + 1 : 0;
  const beside = cut ? lines.slice(0, cut) : lines;
  const more = cut ? lines.slice(cut) : [];
  const hasAbout = !!(headline || data.bio?.trim());
  return (
    <div className={`text-[color:var(--card-ink)] ${s.pad}`}>
      {/* With no name, CardName already shows the Homebase ID */}
      <p
        className={`${LABEL} border-y ${RULE} border-t-2 border-t-[color:var(--card-ink)] ${s.mast}`}
      >
        {ownerName(data) !== data.odinId ? (
          <span className={CARD_TEXT_PLATE}>
            <BreakAtDots text={data.odinId} />
          </span>
        ) : null}
      </p>
      <CardName
        design={design}
        data={data}
        className={`leading-[0.8] tracking-[-0.035em] [&>span+span]:mt-2 [&>span+span]:text-[0.78em] [&>span+span]:text-[color:var(--card-accent)] ${s.name}`}
      />
      <div className={hasArch ? s.body : s.bodyAlone}>
        <div className={page ? 'min-w-0 lg:contents' : 'min-w-0'}>
          {hasAbout ? (
            <div className="min-w-0">
              {headline ? (
                <p dir="auto" className={`italic [overflow-wrap:anywhere] ${s.strap}`}>
                  <span className={CARD_TEXT_PLATE}>{headline}</span>
                </p>
              ) : null}
              <CardBio data={data} className={`${s.bio} text-[color:var(--card-muted)]`} />
            </div>
          ) : null}
          <Lines lines={beside} design={design} s={s} lone={lone} className={s.linesTop} />
        </div>
        {hasArch ? (
          <div className="lg:col-start-3">
            <Arch design={design} data={data} banner={banner} image={image} s={s} />
          </div>
        ) : null}
      </div>
      <div data-lines="more">
        <Lines lines={more} design={design} s={s} lone={false} className={`grid ${s.more}`} />
      </div>
      <div className="mt-8 flex items-end justify-between gap-4">
        {design.blocks.some((block) => block.kind === (page ? 'posts' : 'moments')) ? (
          <Inside data={data} s={s} page={page} />
        ) : null}
        <Socials design={design} data={data} s={s} />
      </div>
    </div>
  );
};
