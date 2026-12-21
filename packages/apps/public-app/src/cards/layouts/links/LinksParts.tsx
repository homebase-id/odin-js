import { useEffect, useState, type CSSProperties, type FC } from 'react';
import { Link } from 'react-router-dom';
import { Chevron, ExternalLink, ImageIcon, type IconProps } from '@homebase-id/common-app/icons';
import { t } from '@homebase-id/common-app';
import {
  CARD_FOCUS,
  CARD_TEXT_PLATE,
  type CardDesign,
  type LayoutProps,
  type Portrait,
} from '../../CardDesign';
import {
  isCardItem,
  ownerName,
  type CardData,
  type CardItem,
  type CardLink,
} from '../../useCardData';
import { flatten, isDark, parseColour, type Rgb } from '../../colour';
import { LOADED_POSTS, POSTS_HREF } from '../../parts/posts';
import {
  CardBlock,
  CardItemText,
  displayUrl,
  featuredLink,
  hasBlockContent,
} from '../../parts/Blocks';
import { CardImg } from '../../parts/CardImg';
import { linkMark, linkThumb } from '../../parts/linkMark';
import { CardPortrait, portraitImage } from '../../parts/Portrait';
import { BreakAtDots, CardName } from '../../parts/Type';
import { CardBanner, CardBio, CardHero, headerImage, nameStep } from '../../parts/Header';

const linkHost = (target: string) => {
  try {
    return new URL(target).host.replace(/^www\./, '');
  } catch {
    return displayUrl(target).split('/')[0];
  }
};

const decode = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const pathSegments = (target: string) => {
  try {
    return new URL(target).pathname.split('/').filter(Boolean).map(decode);
  } catch {
    return [];
  }
};

// Keeps the end of a long host, where the site's own name is, and leaves room for the path
const MAX_HOST = 24;
const shortHost = (host: string) => {
  if (host.length <= MAX_HOST) return host;
  const site = host.split('.').slice(-2).join('.');
  if (site.length < host.length && site.length <= MAX_HOST - 2) return `…${site}`;
  return `${host.slice(0, 9)}…${host.slice(-(MAX_HOST - 10))}`;
};

// A link without a label still goes somewhere; its address becomes the title
// eslint-disable-next-line react-refresh/only-export-components
export const isLinkable = (link: CardLink | CardItem): link is CardLink =>
  !isCardItem(link) &&
  !!link.target?.trim() &&
  !/^\s*(javascript|data|vbscript):/i.test(link.target);

const isShown = (entry: CardLink | CardItem) => isCardItem(entry) || isLinkable(entry);

// Cross-origin pixels cannot be read without CORS, so what is known about hosts that send none lives here:
// a black mark on transparent or a favicon.ico that decodes to nothing
const FAVICON_HINTS: Record<string, 'dark' | 'blank'> = {
  'github.com': 'dark',
  'medium.com': 'blank',
};
const hintFor = (host: string) => {
  const key = Object.keys(FAVICON_HINTS).find((h) => host === h || host.endsWith(`.${h}`));
  return key ? FAVICON_HINTS[key] : undefined;
};

type Verdict = 'ok' | 'dark' | 'failed';

// Reads the pixels when the host allows it; a CORS refusal leaves the plain load's verdict standing
const inspect = (src: string) =>
  new Promise<Verdict | undefined>((resolve) => {
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.referrerPolicy = 'no-referrer';
    probe.onerror = () => resolve(undefined);
    probe.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) return resolve(undefined);
        context.drawImage(probe, 0, 0, size, size);
        const pixels = context.getImageData(0, 0, size, size).data;
        let opaque = 0;
        let light = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 40) continue;
          opaque++;
          light += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        }
        const coverage = opaque / (size * size);
        if (coverage < 0.03) return resolve('failed');
        resolve(coverage < 0.9 && light / opaque < 70 ? 'dark' : 'ok');
      } catch {
        resolve(undefined);
      }
    };
    probe.src = src;
  });

const load = (src: string, minWidth: number) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.onload = () => resolve(image.naturalWidth >= minWidth);
    image.onerror = () => resolve(false);
    image.src = src;
  });

// fill: an apple-touch-icon is an opaque, full-bleed square, so it becomes the whole well
type SiteIcon = { src: string; fill: boolean; dark: boolean } | null;

// Only the site's own icons, never a third-party favicon service that would learn who views the card
const resolveIcon = async (origin: string, host: string): Promise<SiteIcon> => {
  const touch = `${origin}/apple-touch-icon.png`;
  if (await load(touch, 120)) return { src: touch, fill: true, dark: false };
  const hint = hintFor(host);
  const ico = `${origin}/favicon.ico`;
  if (hint === 'blank' || !(await load(ico, 16))) return null;
  const verdict = (await inspect(ico)) ?? (hint === 'dark' ? 'dark' : 'ok');
  return verdict === 'failed' ? null : { src: ico, fill: false, dark: verdict === 'dark' };
};

// One answer per site for the page's lifetime, so a repeated host never resolves two ways
const pendingIcons = new Map<string, Promise<SiteIcon>>();
const settledIcons = new Map<string, SiteIcon>();
const siteOrigin = (target: string) => {
  try {
    const { protocol, host } = new URL(target);
    return protocol === 'http:' || protocol === 'https:' ? `${protocol}//${host}` : '';
  } catch {
    return '';
  }
};

const useSiteIcon = (target: string) => {
  const origin = siteOrigin(target);
  const [icon, setIcon] = useState<SiteIcon | undefined>(() =>
    origin ? settledIcons.get(origin) : null
  );
  useEffect(() => {
    if (!origin) return setIcon(null);
    if (settledIcons.has(origin)) return setIcon(settledIcons.get(origin));
    let live = true;
    let pending = pendingIcons.get(origin);
    if (!pending) {
      pending = resolveIcon(origin, linkHost(target)).then((found) => {
        settledIcons.set(origin, found);
        return found;
      });
      pendingIcons.set(origin, pending);
    }
    pending.then((found) => live && setIcon(found));
    return () => {
      live = false;
    };
  }, [origin, target]);
  return icon;
};

// Five turns, none of them zero, so an initial never reads as the accent's own well
const hueOf = (text: string) => {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return 60 + (Math.abs(hash) % 5) * 60;
};

// Each site's initial gets its own turn of the accent's hue, so a column of initials reads as
// different places. Browsers without relative colour keep the accent well
const monogramStyle = (host: string): CSSProperties => {
  const ink = `oklch(from var(--card-accent) l max(c, 0.11) calc(h + ${hueOf(host)}))`;
  return {
    color: ink,
    backgroundColor: `color-mix(in oklch, ${ink} 15%, var(--card-surface))`,
  };
};

const initial = (link: CardLink) =>
  (Array.from(link.text.trim())[0] ?? Array.from(linkHost(link.target))[0] ?? '?').toUpperCase();

// Tiles and favicon wells take their corners from the portrait, so a square portrait gets square chrome
const RADII: Record<Portrait['shape'], { tile: string; well: string; hero: string }> = {
  circle: { tile: '18px', well: '9999px', hero: '22px' },
  ellipse: { tile: '18px', well: '9999px', hero: '22px' },
  rounded: { tile: '14px', well: '12px', hero: '18px' },
  square: { tile: '6px', well: '4px', hero: '8px' },
};

// eslint-disable-next-line react-refresh/only-export-components
export const linksVars = (design: CardDesign) => {
  const radii = RADII[design.portraits[0]?.shape ?? 'circle'];
  // A photo backdrop's surface is translucent; text on the accent needs it solid
  const surface = flatten(
    design.palette.surface,
    parseColour(design.palette.ground).slice(0, 3) as Rgb
  );
  return {
    '--links-tile-radius': radii.tile,
    '--links-well-radius': radii.well,
    '--links-hero-radius': radii.hero,
    // A black mark drawn for a light browser tab turns white on a dark tile; glass and outline tiles show the ground
    '--links-dark-mark': isDark(
      design.buttons?.fill === 'glass' || design.buttons?.fill === 'outline'
        ? (parseColour(design.palette.ground).slice(0, 3) as Rgb)
        : surface
    )
      ? 'invert(1)'
      : 'none',
    '--links-surface-solid': `rgb(${surface.join(',')})`,
  } as CSSProperties;
};

const WASH =
  'pointer-events-none absolute -top-32 left-1/2 -z-10 h-[440px] w-[640px] -translate-x-1/2 bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--card-accent)_17%,transparent),transparent)]';

const WELL =
  'rounded-[var(--links-well-radius)] bg-[color:color-mix(in_srgb,var(--card-accent)_12%,var(--card-surface))] text-[color:var(--card-accent)]';

// The initial is the placeholder; the icon is laid over it only once it has proven visible.
// The overlay is optional, so a PNG export drops it and keeps the initial
const Favicon = ({ link, large }: { link: CardLink; large?: boolean }) => {
  const origin = siteOrigin(link.target);
  const icon = useSiteIcon(link.target);
  // Until the site has answered, its favicon.ico waits invisibly in place
  const shown =
    icon ??
    (icon === undefined && origin
      ? { src: `${origin}/favicon.ico`, fill: false, dark: false }
      : null);
  return (
    <span
      aria-hidden
      style={monogramStyle(linkHost(link.target))}
      className={`relative flex flex-shrink-0 items-center justify-center overflow-hidden font-semibold ${WELL} ${
        large ? 'h-14 w-14 text-[22px]' : 'h-10 w-10 text-[15px]'
      }`}
    >
      {initial(link)}
      {shown ? (
        <span
          data-card-optional
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${WELL} ${
            icon ? 'opacity-100' : 'opacity-0'
          } ${shown.fill ? '' : 'shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--card-surface-ink)_6%,transparent)]'}`}
        >
          <img
            src={shown.src}
            alt=""
            referrerPolicy="no-referrer"
            data-card-optional
            style={shown.dark ? { filter: 'var(--links-dark-mark)' } : undefined}
            className={
              shown.fill
                ? 'h-full w-full object-cover'
                : `object-contain ${large ? 'h-8 w-8' : 'h-6 w-6'}`
            }
          />
        </span>
      ) : null}
    </span>
  );
};

// The owner's thumbnail or icon, a known site's brand glyph, else the site's favicon
const LinkMark = ({ link, large }: { link: CardLink; large?: boolean }) => {
  const mark = linkMark(link);
  const size = large ? 'h-14 w-14' : 'h-10 w-10';
  if (mark.kind === 'none') return null;
  if (mark.kind === 'site') return <Favicon link={link} large={large} />;
  if (mark.kind === 'thumb')
    return (
      <CardImg
        image={mark.image}
        alt=""
        className={`flex-shrink-0 overflow-hidden rounded-[min(var(--links-well-radius),12px)] ${size}`}
      />
    );
  const Icon = mark.icon;
  return (
    <span aria-hidden className={`flex flex-shrink-0 items-center justify-center ${WELL} ${size}`}>
      <Icon className={large ? 'h-6 w-6' : 'h-[18px] w-[18px]'} />
    </span>
  );
};

// Not mirrored: a mirrored launch arrow reads as "collapse" at this size, and up-and-out reads the same in RTL
const LAUNCH =
  'h-4 w-4 flex-shrink-0 text-[color:var(--links-muted,var(--card-muted))] opacity-60 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100';
const CHEVRON =
  'h-3.5 w-3.5 flex-shrink-0 text-[color:var(--links-muted,var(--card-muted))] opacity-60 transition-opacity group-hover:opacity-100 [&:dir(rtl)]:[transform:scaleX(-1)]';

const TITLE = 'line-clamp-2 text-[15px] font-semibold leading-5 [overflow-wrap:anywhere]';
const SUBTITLE =
  'mt-0.5 block text-[12.5px] leading-4 text-[color:var(--links-muted,var(--card-muted))]';

// Host and path stay left-to-right; inline, so a right-to-left tile still sets them at its start
const Where = ({ host, path }: { host?: string; path?: string }) =>
  host || path ? (
    <span className={SUBTITLE}>
      <span dir="ltr" className="inline-flex max-w-full items-baseline">
        {host ? (
          <span dir="ltr" className="flex-shrink-0">
            {host}
          </span>
        ) : null}
        {path ? (
          <span className={`min-w-0 truncate opacity-80 ${host ? 'ms-1' : ''}`}>{path}</span>
        ) : null}
      </span>
    </span>
  ) : null;

// figma.com becomes "Figma": the name a person would give the link, not its address
const siteName = (host: string) => {
  const labels = host.split('.').filter(Boolean);
  const name = labels.length > 1 ? labels[labels.length - 2] : (labels[0] ?? host);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

const describe = (link: CardLink) => {
  const host = linkHost(link.target);
  const segments = pathSegments(link.target);
  const label = link.text.trim();
  return {
    title: label || siteName(host),
    host: shortHost(host),
    path: segments[0] ? `› ${segments[0]}` : '',
    labelled: !!label,
  };
};

const LinkText = ({ link, featured }: { link: CardLink; featured?: boolean }) => {
  const { title, host, path, labelled } = describe(link);
  const size = featured
    ? 'font-[family-name:var(--card-display)] text-[20px] font-semibold leading-[26px]'
    : 'text-[15px] font-semibold leading-5';
  return (
    <span className="min-w-0 flex-1">
      <span
        dir={labelled ? 'auto' : 'ltr'}
        className={`${size} ${labelled ? 'line-clamp-2 [overflow-wrap:anywhere]' : 'block truncate'}`}
      >
        {title}
      </span>
      <Where host={host} path={path} />
    </span>
  );
};

const external = { target: '_blank', rel: 'noopener noreferrer' } as const;

const TILE_SHADOW =
  'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_0_0_1px_color-mix(in_srgb,var(--card-surface-ink)_8%,transparent)]';
// Only tiles in the owner's button colours set it; flat rows keep the card's muted
const TILE = `[--links-muted:var(--card-button-muted)] group flex min-h-[64px] min-w-0 items-center gap-3.5 rounded-[var(--card-button-radius,var(--links-tile-radius))] bg-[var(--card-button-bg,var(--card-surface))] px-3.5 py-3 text-start text-[color:var(--card-button-ink,var(--card-surface-ink))] [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_1px_2px_rgba(0,0,0,0.05),0_0_0_1px_color-mix(in_srgb,var(--card-surface-ink)_8%,transparent))] transition-colors duration-150 hover:bg-[var(--card-button-hover,color-mix(in_srgb,var(--card-accent)_7%,var(--card-surface)))] active:bg-[var(--card-button-hover,color-mix(in_srgb,var(--card-accent)_12%,var(--card-surface)))] ${CARD_FOCUS}`;

// dir: a title in a right-to-left script turns the whole tile, favicon to its start.
// A thumbnail runs across the top of the tile instead of sitting in the well
const FeaturedTile = ({ link }: { link: CardLink }) => {
  const wide = linkThumb(link);
  const row = (
    <>
      {wide ? null : <LinkMark link={link} large />}
      <LinkText link={link} featured />
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[var(--links-well-radius)] bg-[color:var(--card-accent)] text-[color:var(--card-on-accent)] transition-transform duration-150 group-hover:scale-105">
        <ExternalLink aria-hidden className="h-[18px] w-[18px]" />
      </span>
    </>
  );
  return (
    <a
      href={link.target}
      {...external}
      dir="auto"
      className={`group flex min-w-0 rounded-[var(--card-button-radius,var(--links-hero-radius))] bg-[var(--card-button-bg,color-mix(in_srgb,var(--card-accent)_9%,var(--card-surface)))] text-start text-[color:var(--card-button-ink,var(--card-surface-ink))] transition-[background-color,box-shadow] duration-150 [--links-muted:var(--card-button-muted)] [backdrop-filter:var(--card-button-blur,none)] [box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_0_0_1px_color-mix(in_srgb,var(--card-accent)_22%,transparent))] hover:bg-[var(--card-button-hover,color-mix(in_srgb,var(--card-accent)_14%,var(--card-surface)))] hover:[box-shadow:var(--card-button-ring,0_0_#0000),var(--card-button-shadow,0_8px_22px_-12px_color-mix(in_srgb,var(--card-accent)_55%,transparent),0_0_0_1px_color-mix(in_srgb,var(--card-accent)_35%,transparent))] ${CARD_FOCUS} ${
        wide ? 'flex-col overflow-hidden' : 'items-center gap-4 px-4 py-5'
      }`}
    >
      {wide ? (
        <>
          <CardImg image={wide} alt="" className="aspect-[2/1] w-full" />
          <span className="flex min-w-0 items-center gap-4 px-4 py-4">{row}</span>
        </>
      ) : (
        row
      )}
    </a>
  );
};

const LinkTile = ({ link }: { link: CardLink }) => (
  <a href={link.target} {...external} dir="auto" className={TILE}>
    <LinkMark link={link} />
    <LinkText link={link} />
    <ExternalLink aria-hidden className={LAUNCH} />
  </a>
);

const FLAT_ROW = `group flex min-w-0 items-center gap-3.5 border-t border-[color:color-mix(in_srgb,var(--card-ink)_14%,transparent)] py-3 text-start ${CARD_FOCUS}`;

const LinkList = ({
  design,
  links,
  flat,
  columns,
}: {
  design: CardDesign;
  links: (CardLink | CardItem)[];
  flat: boolean;
  columns?: boolean;
}) => {
  if (flat)
    return (
      <ul className="flex flex-col">
        {links.map((link) => (
          <li key={link.id} className="min-w-0">
            {isCardItem(link) ? (
              <CardItemText item={link} design={design} />
            ) : (
              <a href={link.target} {...external} dir="auto" className={FLAT_ROW}>
                <LinkMark link={link} />
                <LinkText link={link} />
                <ExternalLink aria-hidden className={LAUNCH} />
              </a>
            )}
          </li>
        ))}
      </ul>
    );
  // The featured tile stands where the first link would, ahead of the rest in their order
  const featured = featuredLink(links, isLinkable);
  const first = links.findIndex(isLinkable);
  const at = first < 0 ? links.length : first;
  const rest = links.slice(at).filter((link) => link !== featured);
  const tiles = rest.filter(isLinkable);
  // An odd count lets the last tile run the full width, so the grid never ends on a lone cell
  const twoUp = columns && tiles.length > 3;
  const lastOdd = tiles.length % 2 ? tiles[tiles.length - 1] : undefined;
  return (
    <div className="flex flex-col gap-2">
      {links
        .slice(0, at)
        .filter(isCardItem)
        .map((item) => (
          <CardItemText key={item.id} item={item} design={design} />
        ))}
      {featured ? <FeaturedTile link={featured} /> : null}
      {rest.length ? (
        <ul className={`grid gap-2 ${twoUp ? 'xl:grid-cols-2' : ''}`}>
          {rest.map((link) => (
            <li
              key={link.id}
              className={`grid min-w-0 ${twoUp && (isCardItem(link) || link === lastOdd) ? 'xl:col-span-2' : ''}`}
            >
              {isCardItem(link) ? (
                <CardItemText item={link} design={design} />
              ) : (
                <LinkTile link={link} />
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

// Moments stay on this site, so they read as a place, not as an outbound link
const PlaceTile = ({
  icon: Icon,
  label,
  detail,
  href,
  internal,
}: {
  icon: FC<IconProps>;
  label: string;
  detail: string;
  href: string;
  internal?: boolean;
}) => {
  const content = (
    <>
      <span
        aria-hidden
        className={`flex h-10 w-10 flex-shrink-0 items-center justify-center ${WELL}`}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={TITLE}>{label}</span>
        <span className={`${SUBTITLE} truncate`}>{detail}</span>
      </span>
      <Chevron aria-hidden className={CHEVRON} />
    </>
  );
  return internal ? (
    <Link to={href} className={TILE}>
      {content}
    </Link>
  ) : (
    <a href={href} className={TILE}>
      {content}
    </a>
  );
};

const momentsDetail = (data: CardData) =>
  data.posts.length < LOADED_POSTS
    ? data.posts.length === 1
      ? t('1 post')
      : t('{0} posts', data.posts.length)
    : t('Photos and posts');

const LinksBlock = ({
  block,
  design,
  data,
  columns,
}: {
  block: CardDesign['blocks'][number];
  design: CardDesign;
  data: CardData;
  columns?: boolean;
}) => {
  if (block.kind === 'links' && (block.presentation === 'boxed' || block.presentation === 'row'))
    return (
      <LinkList
        design={design}
        links={data.links.filter(isShown)}
        flat={block.presentation === 'row'}
        columns={columns}
      />
    );
  if (block.presentation === 'boxed' && block.kind === 'moments')
    return (
      <PlaceTile
        icon={ImageIcon}
        label={t('Feed')}
        detail={momentsDetail(data)}
        href={POSTS_HREF}
        internal
      />
    );
  const links = data.links
    .filter(isShown)
    .map((link) => (isCardItem(link) ? link : { ...link, text: describe(link).title }));
  return <CardBlock block={block} design={design} data={{ ...data, links }} />;
};

const handleOf = (social: CardData['socials'][number]) =>
  typeof social.children === 'string' && social.children ? `@${social.children}` : undefined;

const TONAL =
  'bg-[color:color-mix(in_srgb,var(--card-socials-plate)_12%,var(--card-socials-backing,transparent))] text-[color:var(--card-socials)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--card-socials-plate)_22%,var(--card-socials-backing,transparent))]';

// Glyphs are separate round buttons, bar is one connected pill, handles keep each network's mark
// beside the name, wordmark is one tile per network with its name
const SocialButtons = ({ design, data, className }: LayoutProps & { className: string }) => {
  if (!data.socials.length) return null;
  const variant = design.socials;
  const bar = variant === 'bar';
  const list = (
    <ul
      className={`flex ${
        bar
          ? `${TONAL} flex-wrap items-center gap-1 rounded-[1.25rem] p-1`
          : `flex-wrap ${variant === 'glyphs' ? 'gap-3' : 'gap-2'} ${className}`
      }`}
    >
      {data.socials.map((social) => {
        const Icon = social.icon;
        const name = social.type || linkHost(social.link);
        const handle = variant === 'handles' ? handleOf(social) : undefined;
        return (
          <li key={social.link}>
            <a
              href={social.link}
              {...external}
              aria-label={handle ? `${name} ${handle}` : name}
              className={`flex items-center justify-center ${CARD_FOCUS} ${
                bar
                  ? 'h-9 w-9 rounded-full bg-[color:var(--card-socials-backing,transparent)] text-[color:var(--card-socials)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--card-socials-plate)_18%,var(--card-socials-backing,transparent))]'
                  : variant === 'wordmark'
                    ? `h-11 gap-2 rounded-[var(--links-tile-radius)] bg-[var(--card-surface)] pe-4 ps-3 text-[14px] font-semibold text-[color:var(--card-surface-ink)] ${TILE_SHADOW}`
                    : `${TONAL} ${
                        handle
                          ? 'h-8 gap-1.5 rounded-[var(--links-tile-radius)] pe-3 ps-2.5 text-[12.5px] font-medium'
                          : 'h-10 w-10 rounded-[var(--links-well-radius)]'
                      }`
              }`}
            >
              <Icon
                className={
                  handle
                    ? 'h-3.5 w-3.5 flex-shrink-0'
                    : variant === 'wordmark'
                      ? 'h-5 w-5 flex-shrink-0 text-[color:var(--card-accent)]'
                      : 'h-[18px] w-[18px]'
                }
              />
              {handle ? (
                <span dir="ltr" className="text-[color:var(--card-ink)]">
                  {handle}
                </span>
              ) : variant === 'wordmark' ? (
                <span className="capitalize">{name}</span>
              ) : null}
            </a>
          </li>
        );
      })}
    </ul>
  );
  return bar ? <div className={`flex ${className}`}>{list}</div> : list;
};

const SIZES = {
  card: {
    portrait: 'h-[96px] w-[96px]',
    name: 'text-[26px]',
    heroName: ['text-[30px]', 'text-[26px]', 'text-[22px]'],
    host: 'text-[13px]',
    hero: 'h-[400px]',
    heroText: '-mt-[120px] min-h-[120px]',
    banner: 'h-[148px]',
    overlap: '-mt-12 mb-4',
  },
  page: {
    portrait: 'h-[128px] w-[128px]',
    name: 'text-[32px]',
    heroName: ['text-[34px]', 'text-[30px]', 'text-[24px]'],
    host: 'text-[14px]',
    hero: 'h-[400px] rounded-[var(--links-hero-radius)]',
    heroText: '-mt-[120px] min-h-[120px] px-6',
    banner: 'h-[150px] rounded-[var(--links-hero-radius)]',
    overlap: '-mt-16 mb-4 lg:ms-6',
  },
} as const;

type Size = keyof typeof SIZES;

// `bleed` takes a hero or banner out to the card's edges
export const LinksIdentity = ({
  design,
  data,
  size,
  split,
  bleed = '',
}: LayoutProps & { size: Size; split?: boolean; bleed?: string }) => {
  const sizes = SIZES[size];
  const [portrait] = design.portraits;
  const image = portrait ? portraitImage(portrait, data) : undefined;
  const cover = headerImage(design, data);
  const layout = cover ? design.header?.layout : undefined;
  const hero = layout === 'hero';
  const muted = hero ? '' : 'text-[color:var(--card-muted)]';
  const align = split
    ? 'items-center text-center lg:items-start lg:text-start'
    : 'items-center text-center';
  const text = (
    <>
      <CardName
        design={design}
        data={data}
        inline
        className={`max-w-full text-balance font-semibold leading-tight ${
          hero ? `line-clamp-3 ${nameStep(ownerName(data), sizes.heroName)}` : sizes.name
        }`}
      />
      {data.headline ? (
        <p
          dir="auto"
          className={`mt-2 line-clamp-3 max-w-full text-[14px] leading-5 [overflow-wrap:anywhere] ${muted}`}
        >
          <span className={CARD_TEXT_PLATE}>{data.headline}</span>
        </p>
      ) : null}
      <CardBio data={data} className={`mt-2 text-[14px] leading-5 ${muted}`} />
      {ownerName(data) !== data.odinId ? (
        <p
          dir="ltr"
          className={`mt-1 max-w-full ${sizes.host} ${
            hero ? 'opacity-80' : 'text-[color:var(--card-muted)]'
          }`}
        >
          <span className={CARD_TEXT_PLATE}>
            <BreakAtDots text={data.odinId} />
          </span>
        </p>
      ) : null}
      <SocialButtons
        design={design}
        data={data}
        className={`mt-4 justify-center ${split ? 'lg:justify-start' : ''}`}
      />
    </>
  );
  if (cover && hero)
    return (
      <CardHero
        image={cover}
        photoClassName={`${sizes.hero} ${bleed}`}
        overlap={`${sizes.heroText} ${align}`}
        className="w-full"
      >
        {text}
      </CardHero>
    );
  return (
    <div className={`relative flex w-full flex-col ${align}`}>
      {layout === 'banner' && cover ? (
        <CardBanner
          image={cover}
          design={design}
          data={data}
          className={`self-stretch ${sizes.banner} ${bleed}`}
        />
      ) : (
        <div aria-hidden className={WASH} />
      )}
      {portrait && image ? (
        <CardPortrait
          portrait={portrait}
          image={image}
          alt={ownerName(data)}
          className={`relative flex-shrink-0 ${sizes.portrait} ${layout === 'banner' ? sizes.overlap : 'mb-4'}`}
        />
      ) : layout === 'banner' ? (
        <div className="h-5" />
      ) : null}
      {text}
    </div>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const hasLinks = (data: CardData) => data.links.some(isShown);

export const LinksList = ({
  design,
  data,
  skipMoments,
  emptyNote = true,
  columns,
}: LayoutProps & { skipMoments?: boolean; emptyNote?: boolean; columns?: boolean }) => {
  const blocks = design.blocks.filter(
    (block) =>
      block.kind !== 'posts' &&
      !(skipMoments && block.kind === 'moments') &&
      (block.kind === 'links' ? hasLinks(data) : hasBlockContent(block.kind, data))
  );
  if (!blocks.length)
    return emptyNote ? (
      <p className="py-6 text-center text-[13px] text-[color:var(--card-muted)]">
        {t('No links yet')}
      </p>
    ) : null;
  return (
    <nav aria-label={t('Links')} className="flex w-full flex-col gap-3">
      {blocks.map((block) => (
        <LinksBlock key={block.kind} block={block} design={design} data={data} columns={columns} />
      ))}
    </nav>
  );
};
