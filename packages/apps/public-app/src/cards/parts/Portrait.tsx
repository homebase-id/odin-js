import type { CSSProperties } from 'react';
import { CardImg } from './CardImg';
import type { CardData, CardPhoto } from '../useCardData';
import { portraitZoom, type Portrait } from '../CardDesign';

const SHAPES: Record<Portrait['shape'], string> = {
  circle: 'rounded-full',
  square: 'rounded-none',
  rounded: 'rounded-[22%]',
  ellipse: 'rounded-[50%]',
};
// An ellipse is drawn 88:112 inside whatever box the layout gives, so it never collapses to a circle in a square box
// hard: a dark drop straight down, as the board reference draws it (0 8px 18px at 45%)
const SHADOWS = {
  hard: 'shadow-[0_8px_18px_rgba(0,0,0,0.45)]',
  soft: 'shadow-[0_10px_24px_-10px_rgba(0,0,0,0.35)]',
};

// eslint-disable-next-line react-refresh/only-export-components
export const portraitImage = (portrait: Portrait, data: CardData) =>
  portrait.source === 'photo' ? data.photo : data.header;

export const CardPortrait = ({
  portrait,
  image,
  alt,
  className,
  style,
}: {
  portrait: Portrait;
  image: CardPhoto | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
}) => {
  if (!image) return null;
  return (
    <div
      className={`relative ${className ?? ''}`}
      style={{
        ...style,
        ...(portrait.tilt ? { transform: `rotate(${portrait.tilt}deg)` } : null),
        ...(portrait.size && portrait.size !== 'medium'
          ? { zoom: portraitZoom(portrait.size) }
          : null),
      }}
    >
      {portrait.tape ? (
        <span
          aria-hidden
          className="absolute -top-2 left-1/2 z-10 h-5 w-16 -translate-x-1/2 -rotate-3"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--card-muted) 35%, var(--card-surface))',
            opacity: 0.85,
          }}
        />
      ) : null}
      <div
        className={`overflow-hidden ${
          portrait.shape === 'ellipse'
            ? 'absolute inset-y-0 left-1/2 aspect-[88/112] -translate-x-1/2'
            : 'h-full w-full'
        } ${SHAPES[portrait.shape]} ${
          portrait.shadow ? SHADOWS[portrait.shadow] : ''
        } ${portrait.mono ? 'grayscale' : ''}`}
        style={
          portrait.ring ? { border: `${portrait.ring}px solid var(--card-surface)` } : undefined
        }
      >
        <CardImg image={image} alt={alt} className="h-full w-full" />
      </div>
    </div>
  );
};

// CardPortrait is always relative, so a wrapper places it; the ring parts it from the banner under it.
// The fixed-size wrapper takes the zoom: on the h-full w-full portrait it would scale only the ring.
export const CornerPortrait = ({
  portrait,
  image,
  alt,
  className,
}: {
  portrait: Portrait;
  image: CardPhoto;
  alt: string;
  className: string;
}) => (
  <div
    className={`absolute ${className}`}
    style={
      portrait.size && portrait.size !== 'medium'
        ? { zoom: portraitZoom(portrait.size) }
        : undefined
    }
  >
    <CardPortrait
      portrait={{ ...portrait, size: undefined, ring: portrait.ring ?? 4 }}
      image={image}
      alt={alt}
      className="h-full w-full"
    />
  </div>
);
