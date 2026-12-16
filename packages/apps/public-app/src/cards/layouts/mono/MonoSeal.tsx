import { CARD_FOCUS, CARD_TEXT_PLATE, type LayoutProps } from '../../CardDesign';
import { CardItemText } from '../../parts/Blocks';
import { CornerPortrait, portraitImage } from '../../parts/Portrait';
import { CardName, firstGrapheme, shownName } from '../../parts/Type';
import { CardBanner, CardBio, headerImage, nameStep } from '../../parts/Header';
import { CardSocials, SocialTiles } from '../../parts/Socials';
import { EntryLink, numberedEntries, type NumberedEntry } from '../../parts/numbered';
import { PostThumbs, showsPosts } from '../../parts/PostThumbs';

const PRESS = 'transition-colors duration-150 motion-reduce:transition-none';
const LINE = 'border-[color:color-mix(in_srgb,var(--card-ink)_18%,transparent)]';
// Past this many lines the links pair up in two columns
const PAIRED = 7;
// One link (and the feed) closes with a second ornament
const SHORT = 2;

// The grid row of each entry, so only the rows above the last draw a rule; an item spans its own row
const listRows = (lines: NumberedEntry[], columns: number) => {
  let row = 0;
  let column = 0;
  return lines.map(({ entry }) => {
    if ('kind' in entry || column === columns) {
      if (column) row++;
      column = 0;
    }
    const at = row;
    column = 'kind' in entry ? columns : column + 1;
    return at;
  });
};

const SIZES = {
  card: {
    pad: 'min-h-[inherit] px-5 pb-8',
    banner: '-mx-5 w-[calc(100%+2.5rem)] h-[120px]',
    seal: 'h-[156px] w-[156px] text-[118px]',
    sealUnder: '-mt-[72px]',
    sealTop: 'mt-10',
    avatar: 'h-[50px] w-[50px] -end-0.5 bottom-1',
    name: ['text-[31px]', 'text-[27px]', 'text-[23px]'],
    headline: 'mt-1.5 text-[16px]',
    bio: 'mt-2 max-w-[250px] text-[12.5px] leading-[1.5]',
    ornament: 'w-[150px]',
    list: 'w-full max-w-[240px]',
    listPaired: 'w-full max-w-[320px] grid-cols-2 gap-x-6',
    link: 'py-3 text-[19px]',
    linkPaired: 'py-2.5 text-[16px]',
    thumbs: 'grid-flow-col auto-cols-[58px] gap-3',
    thumb: 'h-[58px]',
    posts: 3,
  },
  page: {
    pad: 'flex-1 px-6 pb-16',
    banner: '-mx-6 w-[calc(100%+3rem)] h-[280px]',
    seal: 'h-[220px] w-[220px] text-[168px]',
    sealUnder: '-mt-[100px]',
    sealTop: 'mt-16',
    avatar: 'h-[72px] w-[72px] end-0 bottom-2',
    name: ['text-[52px]', 'text-[44px]', 'text-[36px]'],
    headline: 'mt-2 text-[22px]',
    bio: 'mt-3 max-w-[52ch] text-[16px] leading-[1.6]',
    ornament: 'w-[220px]',
    list: 'w-full max-w-[420px]',
    listPaired: 'w-full max-w-[640px] grid-cols-2 gap-x-12',
    link: 'py-4 text-[24px]',
    linkPaired: 'py-3 text-[19px]',
    thumbs: 'grid-flow-col auto-cols-[96px] gap-5',
    thumb: 'h-24',
    posts: 4,
  },
} as const;

const Ornament = ({ className }: { className: string }) => (
  <div
    aria-hidden
    className={`flex items-center gap-2.5 text-[color:var(--card-accent)] ${className}`}
  >
    <i className={`flex-1 border-t ${LINE}`} />
    <i className="h-1.5 w-1.5 rotate-45 bg-current" />
    <i className={`flex-1 border-t ${LINE}`} />
  </div>
);

export const MonoSeal = ({ design, data, size }: LayoutProps & { size: keyof typeof SIZES }) => {
  const s = SIZES[size];
  const page = size === 'page';
  const name = shownName(data);
  const banner = headerImage(design, data);
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const headline = data.headline?.trim();
  const lines = numberedEntries(design, data);
  const paired = lines.length >= PAIRED;
  const rows = listRows(lines, paired ? 2 : 1);
  const lastRow = rows.at(-1) ?? 0;
  return (
    <div className={`flex flex-col items-center text-center text-[color:var(--card-ink)] ${s.pad}`}>
      {banner ? (
        <CardBanner
          design={design}
          data={data}
          image={banner}
          className={`flex-none [mask-image:linear-gradient(#000_30%,transparent)] ${s.banner}`}
        />
      ) : null}
      <div
        className={`relative grid flex-none place-items-center rounded-full bg-[var(--card-ground)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--card-ink)_30%,transparent),0_0_0_8px_var(--card-ground)] ${s.seal} ${banner ? s.sealUnder : s.sealTop}`}
      >
        <span
          aria-hidden
          className="font-[family-name:var(--card-display)] italic leading-none text-[color:var(--card-accent)]"
        >
          {firstGrapheme(name).toUpperCase()}
        </span>
        {image ? (
          <CornerPortrait portrait={portrait} image={image} alt={name} className={s.avatar} />
        ) : null}
      </div>
      <CardName
        design={design}
        data={data}
        inline
        className={`mt-5 max-w-full text-balance font-normal leading-[1.05] tracking-[-0.01em] ${nameStep(name, s.name)}`}
      />
      {headline ? (
        <p
          dir="auto"
          className={`font-[family-name:var(--card-display)] italic text-[color:var(--card-muted)] [overflow-wrap:anywhere] ${s.headline}`}
        >
          <span className={CARD_TEXT_PLATE}>{headline}</span>
        </p>
      ) : null}
      <div className={s.bio}>
        <CardBio data={data} className="text-[color:var(--card-muted)]" />
      </div>
      {lines.length ? (
        <>
          <Ornament className={`mb-1 mt-4 ${s.ornament}`} />
          <ul className={`grid ${paired ? s.listPaired : s.list}`}>
            {lines.map(({ entry }, i) => (
              <li
                key={entry.id}
                className={`${rows[i] < lastRow ? `border-b ${LINE}` : ''} ${'kind' in entry ? 'col-span-full' : ''}`}
              >
                {'kind' in entry ? (
                  <div className="py-3">
                    <CardItemText item={entry} design={design} />
                  </div>
                ) : (
                  <EntryLink
                    line={entry}
                    className={`flex min-h-11 items-center justify-center font-[family-name:var(--card-display)] leading-[1.2] ${PRESS} hover:text-[color:var(--card-accent)] ${CARD_FOCUS} ${paired ? s.linkPaired : s.link}`}
                  >
                    <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
                      <span className={CARD_TEXT_PLATE}>{entry.text}</span>
                    </span>
                  </EntryLink>
                )}
              </li>
            ))}
          </ul>
          {lines.length <= SHORT ? <Ornament className={`mt-1 ${s.ornament}`} /> : null}
        </>
      ) : null}
      {design.socials === 'glyphs' ? (
        <SocialTiles
          socials={data.socials}
          className="mt-4 flex-wrap justify-center"
          tile={`rounded-full border ${LINE} hover:text-[color:var(--card-accent)]`}
        />
      ) : (
        <CardSocials variant={design.socials} data={data} className="mt-4 justify-center" />
      )}
      {showsPosts(design, page) ? (
        <div className="mt-auto pt-8">
          <PostThumbs
            data={data}
            count={s.posts}
            className={s.thumbs}
            item={`rounded-full ${s.thumb}`}
          />
        </div>
      ) : null}
    </div>
  );
};
