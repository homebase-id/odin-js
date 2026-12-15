import { CARD_TEXT_PLATE, type LayoutProps } from '../../CardDesign';
import { CardGround } from '../../parts/Ground';
import { CardName } from '../../parts/Type';
import { CardBlocks, hairlineBlocks } from '../../parts/Blocks';
import { CardSocials } from '../../parts/Socials';
import { CardBio } from '../../parts/Header';
import { collageFrames, Cutout, firstNameOnly, Print } from './frames';

export const CollageCard = ({ design, data }: LayoutProps) => {
  const [print, cutout] = collageFrames({ design, data });

  return (
    <div className="relative flex min-h-[inherit] flex-col px-5 pb-5 pt-7">
      <CardGround design={design} data={data} />

      {print || cutout ? (
        <div className="flex items-start">
          {print ? (
            <Print
              {...print}
              width={49}
              className="ml-[1%] p-2 pb-8"
              tapeClassName="-top-2.5 left-1/2 h-5 w-[38%] -translate-x-1/2 -rotate-3"
            />
          ) : null}
          {cutout ? (
            <Cutout
              {...cutout}
              ring={4}
              width={38}
              className={`ml-auto mr-[1%] ${print ? 'mt-[18%]' : ''}`}
            />
          ) : null}
        </div>
      ) : null}

      <div className={`relative z-10 pl-2 ${print || cutout ? '-mt-11' : 'mt-6'}`}>
        <CardName
          design={design}
          data={firstNameOnly(data)}
          className="text-[56px] font-bold leading-[0.86]"
        />
        {data.headline ? (
          <p className="mt-2 pl-1 font-[family-name:var(--card-label)] text-[22px] font-medium leading-6 text-[color:var(--card-muted)]">
            <span className={CARD_TEXT_PLATE}>{data.headline}</span>
          </p>
        ) : null}
        <CardBio
          data={data}
          className="mt-2 pl-1 text-[14px] leading-5 text-[color:var(--card-muted)]"
        />
      </div>

      <CardBlocks
        design={design}
        data={data}
        kinds={['links', 'moments']}
        className={`mt-7 !gap-2.5 ${hairlineBlocks(design, data, ['links', 'moments']) ? '' : '[&>a:nth-child(even)]:rotate-[0.75deg] [&>a:nth-child(odd)]:rotate-[-0.75deg] [&>a]:[box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_3px_10px_-4px_rgba(0,0,0,0.3))]'}`}
      />

      <div className="mt-auto flex items-center gap-2.5 pt-6">
        <CardSocials variant={design.socials} data={data} className="min-w-0 flex-1" />
      </div>
    </div>
  );
};
