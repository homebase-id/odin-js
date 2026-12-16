import { CARD_FOCUS, CARD_TEXT_PLATE, type SocialsVariant } from '../CardDesign';
import type { CardData } from '../useCardData';

// eslint-disable-next-line react-refresh/only-export-components
export const hostName = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '').split('.')[0];
  } catch {
    return '';
  }
};

// eslint-disable-next-line react-refresh/only-export-components
export const socialLabel = (s: CardData['socials'][number]) => s.type || hostName(s.link) || s.link;

// eslint-disable-next-line react-refresh/only-export-components
export const socialHandles = (socials: CardData['socials']) =>
  socials
    .map((s) => (typeof s.children === 'string' ? `@${s.children}` : null))
    .filter(Boolean)
    .join(' · ');

const GlyphList = ({
  variant,
  socials,
  className,
}: {
  variant: SocialsVariant;
  socials: CardData['socials'];
  className?: string;
}) => {
  const bar = variant === 'bar';
  const list = (
    <ul
      data-socials={variant}
      className={`flex flex-wrap items-center ${
        bar
          ? 'w-fit gap-1 rounded-[1.25rem] bg-[color:color-mix(in_srgb,var(--card-socials-plate)_14%,var(--card-socials-backing,transparent))] p-1 text-[color:var(--card-socials)]'
          : `gap-3 ${className ?? ''}`
      }`}
    >
      {socials.map((s) => {
        const Icon = s.icon;
        return (
          <li key={s.link}>
            <a
              href={s.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={socialLabel(s)}
              className={
                bar
                  ? `flex h-9 w-9 items-center justify-center rounded-full hover:bg-[color:color-mix(in_srgb,var(--card-socials-plate)_18%,transparent)] ${CARD_FOCUS}`
                  : `-m-1.5 block rounded-full bg-[color:var(--card-socials-backing,transparent)] p-1.5 opacity-80 hover:opacity-100 ${CARD_FOCUS}`
              }
            >
              <Icon className={bar ? 'h-5 w-5' : 'h-4 w-4'} />
            </a>
          </li>
        );
      })}
    </ul>
  );
  // The caller's spacing goes on a wrapper, so its padding, gap or border can't reshape the pill
  return bar ? <div className={className}>{list}</div> : list;
};

export const CardSocials = ({
  variant,
  data,
  className,
  boxOnly,
}: {
  variant: SocialsVariant;
  data: CardData;
  className?: string;
  // wordmark: draw the box only; the caller lays out the rest
  boxOnly?: boolean;
}) => {
  const { socials } = data;
  if (!socials.length) return null;

  if (variant === 'handles') {
    const handles = socialHandles(socials);
    return handles ? (
      <p className={`text-xs text-[color:var(--card-muted)] ${className ?? ''}`}>
        <span className={CARD_TEXT_PLATE}>{handles}</span>
      </p>
    ) : null;
  }

  if (variant === 'wordmark') {
    const tile = (s: CardData['socials'][number], large: boolean, cls?: string) => {
      const Icon = s.icon;
      return (
        <a
          href={s.link}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex items-center rounded-2xl bg-[var(--card-surface)] text-[color:var(--card-surface-ink)] shadow-[0_6px_16px_-10px_rgba(0,0,0,0.4)] ${CARD_FOCUS} ${
            large ? 'gap-3 px-4 py-3' : 'gap-2 px-3 py-2 text-sm'
          } ${cls ?? ''}`}
        >
          <Icon className={`text-[color:var(--card-accent)] ${large ? 'h-7 w-7' : 'h-5 w-5'}`} />
          <span className="leading-tight">
            <span className="block font-semibold capitalize">{hostName(s.link)}</span>
            {large && typeof s.children === 'string' ? (
              <span className="block text-sm text-[color:var(--card-muted)]">@{s.children}</span>
            ) : null}
          </span>
        </a>
      );
    };
    if (boxOnly) return tile(socials[0], true, className);
    // A wrapping row of compact tiles, so every network stays inside a fixed-height card
    return (
      <ul
        data-socials="wordmark"
        className={`flex flex-wrap items-center gap-2 ${className ?? ''}`}
      >
        {socials.map((s) => (
          <li key={s.link}>{tile(s, false)}</li>
        ))}
      </ul>
    );
  }

  return <GlyphList variant={variant} socials={socials} className={className} />;
};

// Glyphs as 44px tiles; the layout gives the tile its shape and colours
export const SocialTiles = ({
  socials,
  className,
  tile,
}: {
  socials: CardData['socials'];
  className?: string;
  tile: string;
}) =>
  socials.length ? (
    <ul className={`flex gap-2 ${className ?? ''}`}>
      {socials.map((social) => {
        const Icon = social.icon;
        return (
          <li key={social.link}>
            <a
              href={social.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={socialLabel(social)}
              className={`flex h-11 w-11 items-center justify-center transition-colors duration-150 motion-reduce:transition-none ${CARD_FOCUS} ${tile}`}
            >
              <Icon className="h-4 w-4" />
            </a>
          </li>
        );
      })}
    </ul>
  ) : null;
