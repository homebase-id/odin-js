import { useId } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_FOCUS as FOCUS, CARD_TEXT_PLATE, type LayoutProps } from '../../CardDesign';
import type { CardData, CardPost } from '../../useCardData';
import { CardGround } from '../../parts/Ground';
import { CardName } from '../../parts/Type';
import { CardBlock, isDrawnEntry, isHairline, isUsableLink } from '../../parts/Blocks';
import { CardSocials } from '../../parts/Socials';
import { POSTS_HREF, postDate } from '../../parts/posts';
import { CardSignIn } from '../../parts/SignIn';
import { CardImg } from '../../parts/CardImg';
import { CardBio } from '../../parts/Header';
import { collageFrames, Cutout, firstNameOnly, Print, Tape } from './frames';

// Collage | name | contact column; a column drops out when it has nothing to show.
// Tracks are 282 / 362 / 300 at 1120 and scale down to 768.
const HERO_GRID = {
  both: 'grid-cols-[clamp(180px,28%,340px)_minmax(0,1fr)_clamp(230px,29.8%,300px)]',
  collage: 'grid-cols-[clamp(180px,28%,340px)_minmax(0,1fr)]',
  aside: 'grid-cols-[minmax(0,1fr)_clamp(230px,29.8%,300px)]',
  none: 'grid-cols-1',
};

// Same run of tilts as the reference board, repeated by index
const NOTE_TILTS = [-2, 1.5, -1, 2, -2.5, 1];

const dayMonth = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });
const dayMonthYear = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const formatNoteDate = (date: Date) =>
  (date.getFullYear() === new Date().getFullYear() ? dayMonth : dayMonthYear).format(date);

const AuthControl = () => (
  <CardSignIn className="rounded-full bg-[var(--card-surface)] px-[18px] py-2 text-[13px] font-semibold text-[color:var(--card-surface-ink)] shadow-[0_2px_6px_rgba(0,0,0,0.18)]" />
);

const TopBar = ({ data }: { data: CardData }) => {
  const firstLink = data.links.find(isUsableLink);
  return (
    <header className="absolute right-[30px] top-5 z-20 flex items-center gap-5">
      {data.posts.length || firstLink ? (
        <nav
          aria-label={t('Sections')}
          className="flex items-center gap-5 text-[13px] font-semibold"
        >
          {data.posts.length ? (
            <Link to={POSTS_HREF} className={`rounded-sm hover:underline ${FOCUS}`}>
              {t('Notes')}
            </Link>
          ) : null}
          {firstLink ? (
            <a
              href={firstLink.target}
              target="_blank"
              rel="noopener noreferrer"
              className={`block max-w-[16ch] truncate rounded-sm hover:underline ${FOCUS}`}
            >
              {firstLink.text}
            </a>
          ) : null}
        </nav>
      ) : null}
      <AuthControl />
    </header>
  );
};

const Note = ({ post, tilt }: { post: CardPost; tilt: number }) => {
  const { image, title } = post;
  const date = postDate(post);
  return (
    <li className="relative" style={{ transform: `rotate(${tilt}deg)` }}>
      <Tape className="-top-[9px] left-1/2 h-5 w-[70px] -translate-x-1/2" />
      <Link
        to={post.href}
        className={`block h-full bg-[var(--card-surface)] p-3 pb-6 text-[color:var(--card-surface-ink)] shadow-[0_3px_9px_rgba(0,0,0,0.18)] ${FOCUS}`}
      >
        {image ? (
          <CardImg image={image} alt="" className="aspect-[260/118] w-full" />
        ) : (
          <div
            aria-hidden
            className="aspect-[260/118] w-full"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--card-muted) 18%, var(--card-surface))',
            }}
          />
        )}
        {title ? (
          <p className="line-clamp-3 pt-2.5 font-[family-name:var(--card-display)] text-[26px] font-bold leading-[26px]">
            {title}
          </p>
        ) : (
          <span className="sr-only">{t('Untitled')}</span>
        )}
        <time
          dateTime={date.toISOString()}
          className="block pt-1.5 text-[13px] font-medium text-[color:var(--card-muted)]"
        >
          {formatNoteDate(date)}
        </time>
      </Link>
    </li>
  );
};

const Notes = ({ posts }: { posts: CardPost[] }) => {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="px-[5.7%] pt-[18px]">
      <div className="flex items-end gap-5">
        <h2
          id={headingId}
          className="font-[family-name:var(--card-display)] text-[64px] font-bold leading-[50px]"
        >
          {t('Notes')}
        </h2>
        <div aria-hidden className="mb-3 h-0.5 flex-1 bg-[var(--card-ink)] opacity-[0.18]" />
        <Link
          to={POSTS_HREF}
          className={`rounded-sm pb-1 font-[family-name:var(--card-label)] text-2xl text-[color:var(--card-muted)] hover:text-[color:var(--card-ink)] ${FOCUS}`}
        >
          {t('more in the drawer')} <span aria-hidden>&rarr;</span>
        </Link>
      </div>
      <ul className="grid grid-cols-3 gap-x-[46px] gap-y-10 px-3 pt-[34px]">
        {posts.map((post, index) => (
          <Note key={post.id} post={post} tilt={NOTE_TILTS[index % NOTE_TILTS.length]} />
        ))}
      </ul>
    </section>
  );
};

export const CollagePage = ({ design, data }: LayoutProps) => {
  const [print, cutout] = collageFrames({ design, data });
  const socials = data.socials;
  const linksBlock = design.blocks.find((b) => b.kind === 'links');
  // The top bar carries the first link
  const firstLink = data.links.find(isUsableLink);
  const moreLinks = linksBlock
    ? data.links.filter((entry) => entry !== firstLink && isDrawnEntry(entry))
    : [];
  const hasCollage = !!(print || cutout);
  const wordmark = design.socials === 'wordmark';
  const hasAside = (wordmark && socials.length > 0) || !!data.header || moreLinks.length > 0;
  const grid =
    HERO_GRID[hasCollage ? (hasAside ? 'both' : 'collage') : hasAside ? 'aside' : 'none'];
  // The wordmark box shows the first social; the glyphs under the name carry the rest
  const restData = wordmark ? { ...data, socials: socials.slice(1) } : data;

  return (
    <div className="relative min-h-[inherit]">
      <CardGround design={design} data={data} />
      <div className="relative mx-auto max-w-[1280px] pb-24">
        <TopBar data={data} />

        <main>
          <div className={`grid min-h-[560px] items-start gap-x-8 px-[5%] ${grid}`}>
            {hasCollage ? (
              <div className="flex flex-col items-start pb-6">
                {print ? (
                  <Print
                    {...print}
                    width={80}
                    className="mt-11 px-[9px] pb-9 pt-[9px]"
                    tapeClassName="-top-3.5 left-1/2 h-6 w-[35%] -translate-x-1/2 -rotate-3"
                  />
                ) : null}
                {cutout ? (
                  <Cutout
                    {...cutout}
                    ring={7}
                    width={61}
                    rightAlign={!!print}
                    className={print ? '-mt-2' : 'ml-[10%] mt-11'}
                  />
                ) : null}
              </div>
            ) : null}

            <div className="self-center py-10 [container-type:inline-size]">
              <CardName
                design={design}
                data={firstNameOnly(data)}
                className="origin-left -rotate-2 text-[length:clamp(56px,34cqw,124px)] font-bold leading-[0.84]"
              />
              {data.headline ? (
                <p className="pl-2.5 pt-3 font-[family-name:var(--card-label)] text-[length:clamp(24px,11cqw,40px)] font-medium leading-none text-[color:var(--card-muted)]">
                  <span className={CARD_TEXT_PLATE}>{data.headline}</span>
                </p>
              ) : null}
              <CardBio
                data={data}
                className="max-w-[28rem] pl-2.5 pt-4 text-[16px] leading-6 text-[color:var(--card-muted)]"
              />
              <div className="pl-3 pt-[22px]">
                <CardSocials
                  variant={wordmark ? 'glyphs' : design.socials}
                  data={restData}
                  className={
                    design.socials === 'bar'
                      ? undefined
                      : '!gap-4 text-[color:var(--card-muted)] [&_a:hover]:text-[color:var(--card-ink)] [&_a]:opacity-100 [&_svg]:h-[22px] [&_svg]:w-[22px]'
                  }
                />
              </div>
            </div>

            {hasAside ? (
              <div className="flex flex-col gap-3.5 pb-6 pt-[124px]">
                {linksBlock && moreLinks.length ? (
                  <div
                    className={`flex flex-col gap-2.5 ${isHairline(linksBlock.presentation) ? '' : '[&>a:nth-child(even)]:rotate-[0.75deg] [&>a:nth-child(odd)]:rotate-[-0.75deg] [&>a]:[box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_3px_9px_rgba(0,0,0,0.18))]'}`}
                  >
                    <CardBlock
                      block={linksBlock}
                      design={design}
                      data={{ ...data, links: moreLinks }}
                    />
                  </div>
                ) : null}
                {wordmark ? (
                  <CardSocials
                    variant="wordmark"
                    data={data}
                    boxOnly
                    className="rotate-[-1deg] text-[19px] [&_svg]:h-10 [&_svg]:w-10"
                  />
                ) : null}
                {/* The reference captions its map with an address; the headline already sits under the name */}
                {data.header ? (
                  <div className="h-[170px] rotate-1 overflow-hidden rounded-2xl border-[5px] border-[color:var(--card-surface)] shadow-[0_3px_9px_rgba(0,0,0,0.18)]">
                    <CardImg image={data.header} alt="" className="h-full w-full" />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {data.posts.length ? <Notes posts={data.posts.slice(0, 6)} /> : null}
        </main>
      </div>
    </div>
  );
};
