import type { FC, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { Chevron, ImageIcon, IconProps } from '@homebase-id/common-app/icons';
import {
  CARD_FOCUS as focus,
  CARD_TEXT_PLATE,
  type BlockKind,
  type CardDesign,
  type LayoutProps,
  type Presentation,
} from '../CardDesign';
import {
  isCardItem,
  type CardData,
  type CardItem,
  type CardLink,
  type CardPhoto,
  type CardPost,
} from '../useCardData';
import { POSTS_HREF } from './posts';
import { CardImg } from './CardImg';
import { linkGlyph, linkThumb } from './linkMark';

// "https://www.github.com/homebase-id/" -> "github.com/homebase-id", as the dossier rows print it
// eslint-disable-next-line react-refresh/only-export-components
export const displayUrl = (url: string) =>
  url
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/^www\./, '')
    .replace(/\/$/, '');

const Item = ({
  presentation,
  href,
  label,
  icon: Icon,
  url,
  thumbs,
  thumb,
  external,
  internal,
}: {
  presentation: Presentation;
  href: string;
  label: ReactNode;
  icon?: FC<IconProps>;
  url?: string;
  thumbs?: CardPost[];
  thumb?: CardPhoto;
  external?: boolean;
  internal?: boolean;
}) => {
  const linkProps = external ? { target: '_blank', rel: 'noopener noreferrer' } : {};

  if (presentation === 'bare') {
    const className = `block border-t border-[color:var(--card-surface)] py-3 font-[family-name:var(--card-display)] text-lg ${focus}`;
    return internal ? (
      <Link to={href} className={className}>
        {label}
      </Link>
    ) : (
      <a href={href} {...linkProps} className={className}>
        {label}
      </a>
    );
  }

  if (presentation === 'label') {
    const className = `flex min-h-[52px] items-center justify-center rounded-[var(--card-button-radius,16px)] bg-[var(--card-button-bg,var(--card-surface))] px-5 py-3 text-center font-semibold text-[color:var(--card-button-ink,var(--card-surface-ink))] transition-colors duration-150 [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_1px_2px_rgba(0,0,0,0.06),0_3px_10px_rgba(0,0,0,0.10))] hover:bg-[var(--card-button-hover,color-mix(in_srgb,var(--card-surface-ink)_6%,var(--card-surface)))] ${focus}`;
    const content = (
      <span dir="auto" className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
        {label}
      </span>
    );
    return internal ? (
      <Link to={href} className={className}>
        {content}
      </Link>
    ) : (
      <a href={href} {...linkProps} className={className}>
        {content}
      </a>
    );
  }

  if (presentation === 'button') {
    const className = `inline-flex items-center gap-2 rounded-[var(--card-button-radius,9999px)] bg-[var(--card-button-bg,var(--card-ink))] px-5 py-3 font-semibold text-[color:var(--card-button-ink,var(--card-ground))] [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_0_#0000)] ${focus}`;
    const content = (
      <>
        {Icon ? <Icon aria-hidden className="h-5 w-5" /> : null}
        {label}
      </>
    );
    return internal ? (
      <Link to={href} className={className}>
        {content}
      </Link>
    ) : (
      <a href={href} {...linkProps} className={className}>
        {content}
      </a>
    );
  }

  if (presentation === 'row') {
    const className = `flex items-center gap-3 border-t border-[color:var(--card-surface)] py-3 ${focus}`;
    const content = (
      <>
        {Icon ? (
          <Icon aria-hidden className="h-4 w-4 flex-shrink-0 text-[color:var(--card-accent)]" />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block">{label}</span>
          {url ? (
            <span className="block truncate text-xs text-[color:var(--card-muted)]">
              {displayUrl(url)}
            </span>
          ) : null}
        </span>
      </>
    );
    return internal ? (
      <Link to={href} className={className}>
        {content}
      </Link>
    ) : (
      <a href={href} {...linkProps} className={className}>
        {content}
      </a>
    );
  }

  // boxed
  const className = `flex items-center gap-3 rounded-[var(--card-button-radius,0.75rem)] bg-[var(--card-button-bg,var(--card-surface))] px-3 py-2.5 font-semibold text-[color:var(--card-button-ink,var(--card-surface-ink))] [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_4px_0_rgba(0,0,0,0.2))] ${focus}`;
  const content = (
    <>
      {thumb ? (
        <CardImg
          image={thumb}
          alt=""
          className="h-8 w-8 flex-shrink-0 overflow-hidden rounded-lg"
        />
      ) : Icon ? (
        <span
          aria-hidden
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
          style={{
            backgroundColor:
              'color-mix(in srgb, var(--card-button-ink, var(--card-surface-ink)) 10%, transparent)',
          }}
        >
          <Icon className="h-4 w-4" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {thumbs?.length ? (
        <span className="flex gap-1">
          {thumbs.map((post) =>
            post.image ? (
              <CardImg
                key={post.id}
                image={post.image}
                alt=""
                className="h-8 w-8 overflow-hidden rounded-md"
              />
            ) : null
          )}
        </span>
      ) : (
        <Chevron aria-hidden className="h-3 w-3 opacity-60" />
      )}
    </>
  );
  return internal ? (
    <Link to={href} className={className}>
      {content}
    </Link>
  ) : (
    <a href={href} {...linkProps} className={className}>
      {content}
    </a>
  );
};

// A link only counts once it has both something to say and somewhere to go, and only if it
// won't run script in the chat-kmp WebView that renders these
// eslint-disable-next-line react-refresh/only-export-components
export const isUsableLink = (link: CardLink | CardItem): link is CardLink =>
  !isCardItem(link) &&
  !!link.text &&
  !!link.target &&
  !/^\s*(javascript|data|vbscript):/i.test(link.target);

// The card's chosen featured link when it is usable, else the first usable link
// eslint-disable-next-line react-refresh/only-export-components
export const featuredLink = (
  links: (CardLink | CardItem)[],
  usable: (link: CardLink | CardItem) => link is CardLink = isUsableLink
) => {
  const shown = links.filter(usable);
  return shown.find((link) => link.featured === true) ?? shown[0];
};

// eslint-disable-next-line react-refresh/only-export-components
export const isDrawnEntry = (entry: CardLink | CardItem) =>
  isCardItem(entry) || isUsableLink(entry);

// A header reads like the design's section headings, a text block like its bio
export const CardItemText = ({ item, design }: { item: CardItem; design: CardDesign }) =>
  item.kind === 'header' ? (
    <h2
      dir="auto"
      className={`pt-3 font-[family-name:var(--card-display)] text-lg font-semibold leading-6 [overflow-wrap:anywhere] ${
        design.type.displayCase === 'upper' ? 'uppercase' : ''
      }`}
    >
      <span className={CARD_TEXT_PLATE}>{item.text}</span>
    </h2>
  ) : (
    <p
      dir="auto"
      className="text-pretty text-[15px] leading-6 text-[color:var(--card-muted)] [overflow-wrap:anywhere]"
    >
      <span className={CARD_TEXT_PLATE}>{item.text}</span>
    </p>
  );

// Whether a block would render anything at all, so callers can drop it (and CardBlocks itself,
// or a layout's own section heading) instead of showing an empty nav or an orphaned title.
// eslint-disable-next-line react-refresh/only-export-components
export const hasBlockContent = (kind: BlockKind, data: CardData) => {
  // A phone visitor should be able to reach posts even before any post has an image
  if (kind === 'moments') return data.posts.length > 0;
  if (kind === 'links') return data.links.some(isDrawnEntry);
  return false; // posts are rendered by desktop pages
};

// Bare and row blocks are hairline-ruled lists that layouts pack tight; the other presentations are buttons
// eslint-disable-next-line react-refresh/only-export-components
export const isHairline = (presentation: Presentation) =>
  presentation === 'bare' || presentation === 'row';

// eslint-disable-next-line react-refresh/only-export-components
export const drawnBlocks = (design: CardDesign, data: CardData, kinds?: BlockKind[]) =>
  design.blocks.filter(
    (b) => b.kind !== 'posts' && (!kinds || kinds.includes(b.kind)) && hasBlockContent(b.kind, data)
  );

// eslint-disable-next-line react-refresh/only-export-components
export const hairlineBlocks = (design: CardDesign, data: CardData, kinds?: BlockKind[]) =>
  drawnBlocks(design, data, kinds).every((b) => isHairline(b.presentation));

export const CardBlock = ({
  block,
  design,
  data,
}: {
  block: { kind: BlockKind; presentation: Presentation };
  design: CardDesign;
  data: CardData;
}) => {
  if (block.kind === 'moments') {
    if (!data.posts.length) return null;
    // Zero thumbnails is fine: `boxed` falls back to a chevron, `row` never shows thumbs
    const thumbs = data.posts.filter((post) => post.image).slice(0, 3);
    return (
      <Item
        presentation={block.presentation}
        href={POSTS_HREF}
        label={t('Feed')}
        icon={ImageIcon}
        thumbs={thumbs}
        url={`${data.odinId}${POSTS_HREF}`}
        internal
      />
    );
  }

  if (block.kind === 'links')
    return (
      <>
        {data.links
          .filter(isDrawnEntry)
          .map((link) =>
            isCardItem(link) ? (
              <CardItemText key={link.id} item={link} design={design} />
            ) : (
              <Item
                key={link.id}
                presentation={block.presentation}
                href={link.target}
                label={link.text}
                url={link.target}
                icon={linkGlyph(link)}
                thumb={linkThumb(link)}
                external
              />
            )
          )}
      </>
    );

  return null; // posts are rendered by desktop pages
};

export const CardBlocks = ({
  design,
  data,
  kinds,
  className,
  label,
}: LayoutProps & { kinds?: BlockKind[]; className?: string; label?: string }) => {
  const blocks = drawnBlocks(design, data, kinds);
  if (!blocks.length) return null;
  return (
    <nav aria-label={label ?? t('Links')} className={`flex flex-col gap-2 ${className ?? ''}`}>
      {blocks.map((block) => (
        <CardBlock key={block.kind} block={block} design={design} data={data} />
      ))}
    </nav>
  );
};
