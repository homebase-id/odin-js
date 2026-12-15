import { CARD_TEXT_PLATE, type LayoutProps } from '../../CardDesign';
import { ownerName } from '../../useCardData';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, CardHero, headerImage, nameStep } from '../../parts/Header';
import { CardBlocks, hairlineBlocks } from '../../parts/Blocks';
import { CardSocials } from '../../parts/Socials';

// The board's centred column, drawn at two sizes: the phone card and the desktop page.
// `ring` scales the design's ring width with the portrait (4px on the card, 6px on the page).
// `nameGap` only applies below a portrait; without one the name sits at the top of the column.
const SIZES = {
  card: {
    portrait: 'h-[112px] w-[112px]',
    ring: 1,
    name: 'text-[24px]',
    heroName: ['text-[30px]', 'text-[26px]', 'text-[22px]'],
    nameGap: 'mt-4',
    host: 'mt-1 text-[13px]',
    bio: 'mt-2 text-[14px] leading-5',
    hero: 'h-[400px]',
    heroText: '-mt-[112px] min-h-[112px]',
    banner: 'h-[156px]',
    overlap: '-mt-14',
    blocks: 'mt-[22px] !gap-[10px]',
    socials: 'mt-6',
  },
  page: {
    portrait: 'h-[140px] w-[140px]',
    ring: 1.5,
    name: 'text-[32px]',
    heroName: ['text-[36px]', 'text-[30px]', 'text-[26px]'],
    nameGap: 'mt-5',
    host: 'mt-1.5 text-[15px]',
    bio: 'mt-3 text-[16px] leading-6',
    hero: 'h-[420px] rounded-[28px]',
    heroText: '-mt-[120px] min-h-[120px] px-6',
    banner: 'h-[180px] rounded-[28px]',
    overlap: '-mt-[70px]',
    // rows grow to the reference's 58px / 14px radius; the primitive draws 52px / 12px
    blocks: 'mt-7 !gap-3.5 [&>a]:min-h-[58px] [&>a]:rounded-[var(--card-button-radius,14px)]',
    socials: 'mt-[26px]',
  },
} as const;

// `bleed` takes a hero or banner out to the card's edges
export const BoardProfile = ({
  design,
  data,
  size,
  bleed = '',
}: LayoutProps & { size: keyof typeof SIZES; bleed?: string }) => {
  const sizes = SIZES[size];
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const cover = headerImage(design, data);
  const layout = cover ? design.header?.layout : undefined;
  const hero = layout === 'hero';
  const banner = cover && layout === 'banner';

  const identity = (
    <>
      <CardName
        design={design}
        data={data}
        inline
        className={`max-w-full text-balance text-center font-semibold leading-tight ${
          hero ? `line-clamp-3 ${nameStep(ownerName(data), sizes.heroName)}` : sizes.name
        } ${portrait && image && !hero ? sizes.nameGap : ''}`}
      />
      {/* Without a name the heading already is the hostname */}
      {ownerName(data) !== data.odinId ? (
        <p
          className={`max-w-full text-center ${sizes.host} ${hero ? 'opacity-80' : 'text-[color:var(--card-muted)]'}`}
        >
          <span className={CARD_TEXT_PLATE}>
            <BreakAtDots text={data.odinId} />
          </span>
        </p>
      ) : null}
      <CardBio data={data} className={`text-center ${sizes.bio}`} />
    </>
  );

  return (
    <>
      {cover && hero ? (
        <CardHero
          image={cover}
          photoClassName={`${sizes.hero} ${bleed}`}
          overlap={`${sizes.heroText} items-center`}
          className="self-stretch"
        >
          {identity}
        </CardHero>
      ) : (
        <>
          {banner ? (
            <CardBanner
              image={cover}
              design={design}
              data={data}
              className={`self-stretch ${sizes.banner} ${bleed}`}
            />
          ) : null}
          {portrait && image ? (
            <CardPortrait
              portrait={
                portrait.ring ? { ...portrait, ring: portrait.ring * sizes.ring } : portrait
              }
              image={image}
              alt={ownerName(data)}
              className={`relative flex-shrink-0 ${sizes.portrait} ${banner ? sizes.overlap : ''}`}
            />
          ) : banner ? (
            <div className="h-1" />
          ) : null}
          {identity}
        </>
      )}
      {/* Hairline rows keep their 14px corners: the button corners are for buttons only */}
      <CardBlocks
        design={design}
        data={data}
        className={`w-full text-[15px] ${sizes.blocks} ${hairlineBlocks(design, data) ? '[--card-button-radius:14px]' : ''}`}
      />
      <CardSocials variant={design.socials} data={data} className={sizes.socials} />
    </>
  );
};
