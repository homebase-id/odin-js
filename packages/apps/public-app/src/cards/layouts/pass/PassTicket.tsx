import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS, type LayoutProps } from '../../CardDesign';
import { ownerName, type CardData } from '../../useCardData';
import { CardItemText } from '../../parts/Blocks';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage, nameStep } from '../../parts/Header';
import { CardSocials, socialLabel } from '../../parts/Socials';
import { CardArrow } from '../../parts/Arrow';
import { CardImg } from '../../parts/CardImg';
import { numberedEntries, type NumberedEntry } from '../../parts/numbered';
import { formatPostDate, POSTS_HREF, postDate } from '../../parts/posts';

const LABEL =
  'mb-1 block font-[family-name:var(--card-label)] text-[10px] uppercase tracking-[0.16em] text-[color:color-mix(in_srgb,var(--card-surface-ink)_68%,var(--card-surface))]';
const DASH =
  'border-dashed border-[color:color-mix(in_srgb,var(--card-surface-ink)_24%,transparent)]';
const PRESS = 'transition-colors duration-150 motion-reduce:transition-none';
const SOFT = 'text-[color:color-mix(in_srgb,var(--card-surface-ink)_68%,var(--card-surface))]';
// Half-circle bites out of the ticket's edge at the tear line, so the backdrop shows through
const bite = (at: string) => `radial-gradient(circle at ${at}, #0000 14px, #000 14.5px)`;

const SIZES = {
  card: {
    outer: 'p-4',
    ticket: 'flex flex-col',
    main: 'pb-5',
    stub: 'pt-5',
    // bottom corners of the top part, top corners of the stub
    mainMask: `${bite('0 100%')} left / 51% 100% no-repeat, ${bite('100% 100%')} right / 51% 100% no-repeat`,
    stubMask: `${bite('0 0')} left / 51% 100% no-repeat, ${bite('100% 0')} right / 51% 100% no-repeat`,
    tear: 'absolute inset-x-5 top-0 border-t-2',
    pad: 'px-5',
    header: 'h-[118px]',
    avatar: 'h-[68px] w-[68px] end-4 -bottom-8',
    initials: 'text-[56px]',
    name: ['text-[25px]', 'text-[22px]', 'text-[20px]'],
    nameBox: 'mt-4 max-w-[220px]',
    fields: 'mt-4 grid-cols-2 gap-3',
    gate: 'text-[15px]',
    gateLone: 'text-[20px] min-h-14',
    thumbs: 'grid-cols-3 h-[74px]',
  },
  page: {
    outer: 'mx-auto max-w-[1080px] px-6 pt-6 pb-20 lg:px-10',
    ticket: 'grid grid-cols-[1fr_minmax(260px,34%)]',
    main: 'pb-8',
    stub: 'pt-8',
    // right corners of the main part, left corners of the stub
    mainMask: `${bite('100% 0')} top / 100% 51% no-repeat, ${bite('100% 100%')} bottom / 100% 51% no-repeat`,
    stubMask: `${bite('0 0')} top / 100% 51% no-repeat, ${bite('0 100%')} bottom / 100% 51% no-repeat`,
    tear: 'absolute inset-y-6 start-0 border-s-2',
    pad: 'px-8',
    header: 'h-[220px]',
    avatar: 'h-24 w-24 end-8 -bottom-10',
    initials: 'text-[96px]',
    name: ['text-[44px]', 'text-[36px]', 'text-[30px]'],
    nameBox: 'mt-6 max-w-[520px]',
    fields: 'mt-6 grid-cols-3 gap-6',
    gate: 'text-[17px]',
    gateLone: 'text-[22px] min-h-16',
    thumbs: 'grid-cols-4 h-[140px]',
  },
} as const;
type Size = (typeof SIZES)[keyof typeof SIZES];

const initials = (data: CardData) =>
  [data.firstName, data.surName]
    .map((part) => Array.from(part?.trim() ?? '')[0])
    .filter(Boolean)
    .join('')
    .toUpperCase() || Array.from(data.odinId)[0].toUpperCase();

// The banner as the ticket's header; with none, a solid accent band with the initials
const Header = ({ design, data, s }: LayoutProps & { s: Size }) => {
  const banner = headerImage(design, data);
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  return (
    <div className={`relative flex-none ${s.header}`}>
      {banner ? (
        <CardBanner design={design} data={data} image={banner} className="h-full" />
      ) : (
        <div
          aria-hidden
          className={`flex h-full items-center bg-[var(--card-accent)] font-[family-name:var(--card-display)] font-bold leading-none text-[color:var(--card-on-accent)] ${s.pad} ${s.initials}`}
        >
          {initials(data)}
        </div>
      )}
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

const Elsewhere = ({ design, data }: LayoutProps) => {
  if (!data.socials.length) return null;
  return (
    <div>
      <span className={LABEL}>{t('Elsewhere')}</span>
      {design.socials === 'glyphs' ? (
        <ul className="flex flex-wrap gap-1.5">
          {data.socials.map((social) => {
            const Icon = social.icon;
            return (
              <li key={social.link}>
                <a
                  href={social.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={socialLabel(social)}
                  className={`flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--card-accent)] text-[color:var(--card-on-accent)] ${PRESS} hover:bg-[color:color-mix(in_srgb,var(--card-on-accent)_14%,var(--card-accent))] ${CARD_FOCUS}`}
                >
                  <Icon className="h-4 w-4" />
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <CardSocials variant={design.socials} data={data} />
      )}
    </div>
  );
};

const Gates = ({
  design,
  lines,
  s,
}: {
  design: LayoutProps['design'];
  lines: NumberedEntry[];
  s: Size;
}) => {
  if (!lines.length) return null;
  const lone = lines.filter((l) => !('kind' in l.entry)).length === 1;
  return (
    <div className={s.pad}>
      <span className={LABEL}>{t('Gates')}</span>
      <ol>
        {lines.map(({ entry, n }) => (
          <li key={entry.id}>
            {'kind' in entry ? (
              <CardItemText item={entry} design={design} />
            ) : (
              <GateLink line={entry} n={n} className={lone ? s.gateLone : s.gate} />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};

const GateLink = ({
  line,
  n,
  className,
}: {
  line: Exclude<NumberedEntry['entry'], { kind: string }>;
  n: number;
  className: string;
}) => {
  const cls = `grid min-h-11 grid-cols-[32px_1fr_auto] items-center gap-2 border-b py-2 font-semibold ${DASH} ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS} ${className}`;
  const inner = (
    <>
      <span className="font-[family-name:var(--card-label)] text-[10px] font-bold text-[color:var(--card-accent)]">
        {String(n).padStart(2, '0')}
      </span>
      <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
        {line.text}
      </span>
      {line.internal ? null : <CardArrow className="h-4 w-4 opacity-60" />}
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

const Recent = ({ data, s, page }: { data: CardData; s: Size; page: boolean }) => {
  const posts = data.posts.filter((post) => post.image).slice(0, page ? 4 : 3);
  if (!posts.length) return null;
  return (
    <div className={`mt-4 ${s.pad}`}>
      <Link
        to={POSTS_HREF}
        className={`${LABEL} w-fit ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS}`}
      >
        {t('Recent')}
      </Link>
      <ul className={`grid gap-2 ${s.thumbs}`}>
        {posts.map((post) => {
          const date = postDate(post);
          return (
            <li key={post.id} className="h-full overflow-hidden rounded-lg">
              <Link
                to={post.href}
                aria-label={post.title || t('Untitled')}
                title={Number.isNaN(date.getTime()) ? undefined : formatPostDate(date)}
                className={`block h-full ${CARD_FOCUS}`}
              >
                <CardImg image={post.image!} alt="" className="h-full w-full rounded-lg" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

// Bars of a fixed rhythm; it only looks like a barcode
const Barcode = ({ data, s }: { data: CardData; s: Size }) => (
  <div className={`mt-auto flex items-center gap-3 pb-4 pt-3 ${s.pad}`}>
    <i
      aria-hidden
      className="h-8 flex-1 [background:repeating-linear-gradient(90deg,var(--card-surface-ink)_0_2px,transparent_2px_4px,var(--card-surface-ink)_4px_5px,transparent_5px_8px,var(--card-surface-ink)_8px_11px,transparent_11px_12px,var(--card-surface-ink)_12px_13px,transparent_13px_17px)]"
    />
    <span className={`font-[family-name:var(--card-label)] text-[10px] ${SOFT}`}>
      <BreakAtDots text={data.odinId} />
    </span>
  </div>
);

export const PassTicket = ({ design, data, size }: LayoutProps & { size: keyof typeof SIZES }) => {
  const s = SIZES[size];
  const page = size === 'page';
  const name = ownerName(data);
  const headline = data.headline?.trim();
  const lines = numberedEntries(design, data);
  const recent = design.blocks.some((block) => block.kind === (page ? 'posts' : 'moments'));
  const surface = 'bg-[var(--card-surface)] text-[color:var(--card-surface-ink)]';
  return (
    <div className={`flex min-h-[inherit] flex-col ${s.outer}`}>
      {/* The ticket is its own surface, so the ground's text plate has no place on it */}
      <div
        className={`flex-1 overflow-hidden rounded-[22px] [--card-text-pad:0px] [--card-text-plate:transparent] ${s.ticket}`}
      >
        <div className={`flex flex-col ${surface} ${s.main}`} style={{ mask: s.mainMask }}>
          <Header design={design} data={data} s={s} />
          <div className={s.pad}>
            <div className={s.nameBox}>
              <span className={LABEL}>{t('Passenger')}</span>
              <CardName
                design={design}
                data={data}
                inline
                className={`font-bold leading-[1.05] tracking-[-0.02em] ${nameStep(name, s.name)}`}
              />
            </div>
            <div className={`grid ${s.fields}`}>
              {name !== data.odinId ? (
                <div className="min-w-0">
                  <span className={LABEL}>{t('Handle')}</span>
                  <b className="font-[family-name:var(--card-label)] text-[14px] [overflow-wrap:anywhere]">
                    <BreakAtDots text={data.odinId} />
                  </b>
                </div>
              ) : null}
              <Elsewhere design={design} data={data} />
            </div>
            {headline ? (
              <p className="mt-4">
                <span className={LABEL}>{t('Status')}</span>
                <span dir="auto" className="block text-[14px] font-semibold leading-snug">
                  {headline}
                </span>
              </p>
            ) : null}
            <CardBio data={data} className={`mt-1 text-[12px] leading-[1.4] ${SOFT}`} />
          </div>
          {page && recent ? <Recent data={data} s={s} page /> : null}
        </div>
        <div className={`relative flex flex-col ${surface} ${s.stub}`} style={{ mask: s.stubMask }}>
          <div aria-hidden className={`${s.tear} ${DASH}`} />
          <Gates design={design} lines={lines} s={s} />
          {!page && recent ? <Recent data={data} s={s} page={false} /> : null}
          <Barcode data={data} s={s} />
        </div>
      </div>
    </div>
  );
};
