import { useEffect, useState, type ReactNode } from 'react';
import { BANNER_DESIGNS, CARD_TEXT_PLATE, type CardDesign } from '../CardDesign';
import type { CardData } from '../useCardData';
import { CardImg } from './CardImg';
import { bandGradient, bannerFill, colourSource, dominantColours, plainBand } from './banner';

const BIO_MAX = 160;

const truncateCodePoints = (text: string, max: number) => {
  const points = Array.from(text);
  return points.length > max ? `${points.slice(0, max).join('').trimEnd()}…` : text;
};

// A banner design with no band to draw has nothing on it either, so it takes its no-banner layout
// eslint-disable-next-line react-refresh/only-export-components
export const headerImage = (design: CardDesign, data: CardData) =>
  !design.header ||
  design.header.source === 'none' ||
  (BANNER_DESIGNS.includes(design.layout) && bannerFill(design, data) === 'none')
    ? undefined
    : data[design.header.source];

// Picks one of three sizes, large to small, by the name's length in code points
// eslint-disable-next-line react-refresh/only-export-components
export const nameStep = <T,>(name: string, [large, medium, small]: readonly [T, T, T]) => {
  const length = Array.from(name).length;
  return length > 32 ? small : length > 18 ? medium : large;
};

export const CardBio = ({ data, className }: { data: CardData; className?: string }) => {
  const bio = data.bio?.trim();
  if (!bio) return null;
  return (
    <p
      dir="auto"
      className={`line-clamp-3 max-w-full text-pretty [overflow-wrap:anywhere] ${className ?? ''}`}
    >
      <span className={CARD_TEXT_PLATE}>{truncateCodePoints(bio, BIO_MAX)}</span>
    </p>
  );
};

// The photo fades out rather than under a ground-coloured overlay, so the pattern or backdrop behind the card
// carries on through it. The text sits where at most 30% of the photo is left, which keeps the palette's ink and
// the ground-coloured halo readable over any photo
const HERO_FADE =
  'linear-gradient(to bottom, #000 30%, rgba(0,0,0,0.3) 62%, rgba(0,0,0,0.08) 80%, transparent 94%)';
const HALO = '[text-shadow:0_0_14px_var(--card-ground),0_0_2px_var(--card-ground)]';

export const CardHero = ({
  image,
  photoClassName,
  overlap,
  className,
  children,
}: {
  image: NonNullable<CardData['photo']>;
  photoClassName: string;
  overlap: string;
  className?: string;
  children: ReactNode;
}) => (
  <div className={`relative ${className ?? ''}`}>
    <div
      aria-hidden
      className={`relative overflow-hidden ${photoClassName}`}
      style={{ maskImage: HERO_FADE, WebkitMaskImage: HERO_FADE }}
    >
      <CardImg image={image} alt="" className="absolute inset-0 h-full w-full" />
    </div>
    <div className={`relative flex flex-col justify-end ${HALO} ${overlap}`}>{children}</div>
  </div>
);

const SAMPLE = 24;

const useBandColours = (src: string | undefined) => {
  const [read, setRead] = useState<{ src: string; colours: string[] }>();
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const context = document
        .createElement('canvas')
        .getContext('2d', { willReadFrequently: true });
      if (!context) return;
      context.canvas.width = context.canvas.height = SAMPLE;
      context.drawImage(img, 0, 0, SAMPLE, SAMPLE);
      setRead({ src, colours: dominantColours(context.getImageData(0, 0, SAMPLE, SAMPLE).data) });
    };
    img.onerror = () => setRead({ src, colours: [] });
    img.src = src;
    return () => {
      img.onload = img.onerror = null;
    };
  }, [src]);
  return read && read.src === src ? read.colours : undefined;
};

export const CardBanner = ({
  design,
  data,
  image,
  className,
}: {
  design: CardDesign;
  data: CardData;
  image: NonNullable<CardData['photo']>;
  className?: string;
}) => {
  const fill = bannerFill(design, data);
  const source = fill === 'colours' ? colourSource(image) : undefined;
  const colours = useBandColours(source);
  return (
    <div
      aria-hidden
      data-card-pending={source && !colours ? '' : undefined}
      className={`relative isolate overflow-hidden ${className ?? ''}`}
      style={
        fill === 'colours'
          ? { background: bandGradient(colours ?? []) ?? plainBand(design) }
          : undefined
      }
    >
      {fill === 'image' ? (
        <>
          <CardImg image={image} alt="" className="absolute inset-0 h-full w-full" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/15 to-transparent" />
        </>
      ) : null}
    </div>
  );
};
