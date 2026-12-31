import { createContext, useContext, type FC } from 'react';
import type { Background, Block, ContainerBlock, DetailsBlock, Space } from './siteFormat';
import { isContainer } from './siteFormat';
import { PatternArt } from '../cards/parts/Background';
import { Chevron } from '@homebase-id/common-app/icons';
import { LinesContext, useSite } from './SiteContext';
import { SitePicture } from './SitePicture';
import { useHasPicture } from './sitePictures';
import { ButtonView, HeadingView, IconView, MenuView, PictureView, TextView } from './Content';
import {
  Banner,
  Bio,
  ChannelList,
  ConnectionList,
  ExperienceList,
  Follow,
  LinkList,
  Name,
  Photo,
  PictureList,
  PostList,
  SocialList,
  Status,
} from './Profile';
import {
  BANDS,
  BOX_ALIGN,
  COLUMNS,
  FOCUS,
  GAPS,
  groundOf,
  HEADING_CLASS,
  HEIGHTS,
  JUSTIFY,
  lines,
  OVERLAPS,
  PADDING,
  PLACES,
  radius,
  shadow,
  type Lines,
  WIDTHS,
} from './siteLook';

// Every block of the format, drawn by one component
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const VIEWS: Record<Exclude<Block['kind'], 'box' | 'row' | 'grid'>, FC<{ block: any }>> = {
  heading: HeadingView,
  text: TextView,
  picture: PictureView,
  button: ButtonView,
  icon: IconView,
  menu: MenuView,
  line: () => <hr className="border-outline-variant" />,
  details: (props) => <Details {...props} />,
  name: Name,
  photo: Photo,
  banner: Banner,
  status: Status,
  follow: Follow,
  bio: Bio,
  experience: ExperienceList,
  social: SocialList,
  links: LinkList,
  posts: PostList,
  channels: ChannelList,
  pictures: PictureList,
  connections: ConnectionList,
};

// As wide as what is in them; the other blocks take the room there is
const isSized = (block: Block) => {
  if (block.kind === 'photo') return block.size !== 'full';
  if (block.kind === 'links' || block.kind === 'channels')
    return block.look === 'buttons' && !block.columns;
  return ['name', 'status', 'social', 'icon', 'button', 'follow', 'menu'].includes(block.kind);
};

// Whether the page's edge is still bare, so a part of page width has to keep off it itself
const EdgeContext = createContext(false);

export const BlockView = ({ block, className }: { block: Block; className?: string }) => {
  if (isContainer(block)) return <Container block={block} place="inside" className={className} />;
  const View = VIEWS[block.kind];
  return (
    <div className={`${className ?? ''} min-w-0 empty:hidden`}>
      <View block={block} />
    </div>
  );
};

const SHARES = { narrow: 'lg:w-1/3 lg:flex-none', wide: 'lg:w-2/3 lg:flex-initial' };
// A row stands side by side from this size of screen on, below each other before it
const SIDE_BY_SIDE = {
  md: {
    row: 'md:flex-row',
    reverse: 'md:flex-row-reverse md:justify-end',
    text: 'md:text-start',
    fit: 'md:w-auto md:max-w-[60%]',
    rest: 'md:w-auto md:flex-1',
  },
  lg: {
    row: 'lg:flex-row',
    reverse: 'lg:flex-row-reverse lg:justify-end',
    text: 'lg:text-start',
    fit: 'lg:w-auto lg:max-w-[60%]',
    rest: 'lg:w-auto lg:flex-1',
  },
};
const OPPOSITE = { start: 'end', center: 'center', end: 'start' } as const;
const SELF = { start: 'me-auto', center: 'mx-auto', end: 'ms-auto' };

export const Container = ({
  block,
  place,
  room = 'medium',
  className = '',
}: {
  block: ContainerBlock;
  place: 'edge' | 'page' | 'inside';
  room?: Space;
  className?: string;
}) => {
  const hasPicture = useHasPicture();
  const outer = useContext(LinesContext);
  const atEdge = useContext(EdgeContext);
  const { kind, blocks, align, space = 'medium', background, height } = block;

  // A shadow falls from something
  const color: Background | undefined =
    background ?? (block.shadow && block.shadow !== 'none' ? { color: 'surface' } : undefined);
  const ground = color && groundOf(color, blocks.length > 0, hasPicture);
  const framed = !!color || block.border;
  const padding =
    place === 'edge'
      ? room === 'none'
        ? ''
        : `px-5 ${BANDS[room]}`
      : framed
        ? PADDING[space]
        : '';
  const bare = place === 'edge' && !padding;

  const wraps = kind === 'row' && blocks.every(isSized);
  const at = kind === 'row' && !wraps ? (blocks.some(isSized) ? 'md' : 'lg') : undefined;
  const side = at && SIDE_BY_SIDE[at];
  const own: Lines = {
    phone: outer.fixed ?? align ?? outer.phone,
    at: outer.at,
    wide: align ?? outer.wide,
  };
  // A row's align is across it, so its boxes side by side line up by their own
  const inner: Lines = at
    ? { phone: align ?? own.phone, at, wide: align ? 'start' : own.wide, fixed: align }
    : own;

  // Lines up as `own` says, also when the order is turned round
  const wrapLines = block.reverse
    ? { ...own, phone: OPPOSITE[own.phone], wide: OPPOSITE[own.wide] }
    : own;
  const layout = (() => {
    if (kind === 'grid') return `grid ${COLUMNS[block.columns ?? 3]} ${GAPS[space]}`;
    if (wraps)
      return `flex ${block.reverse ? 'flex-row-reverse' : 'flex-row'} flex-wrap items-center ${GAPS[space]} ${lines(JUSTIFY, wrapLines)}`;
    if (side)
      return `flex flex-col ${GAPS[space]} ${block.reverse ? side.reverse : side.row} ${
        align ? `${BOX_ALIGN[''][align]} ${side.text}` : 'items-stretch'
      }`;
    return `flex flex-col ${GAPS[space]} ${lines(BOX_ALIGN, own)}`;
  })();

  const childClass = (child: Block) => {
    if (kind === 'grid') return '';
    if (wraps) return child.kind === 'follow' || child.kind === 'button' ? 'max-sm:grow' : '';
    if (isSized(child)) return 'max-w-full shrink-0';
    if (!side) return 'w-full';
    if (!child.share) return `w-full ${side.rest}`;
    return `w-full ${child.share === 'fit' ? side.fit : SHARES[child.share]}`;
  };

  const width = place === 'page' ? (block.width ?? 'page') : block.width;
  const centred = place === 'page' || atEdge || width === 'page';
  const widthClass = width && `w-full ${WIDTHS[width]} ${centred ? 'mx-auto' : SELF[outer.wide]}`;

  // In a box the blocks have the height to themselves; the others are placed in it as a whole
  const isPlaced = !!height && kind !== 'box';
  const placeClass = height && kind === 'box' ? PLACES[block.place ?? 'middle'] : '';
  const drawn = blocks.map((child, index) => (
    <BlockView key={index} block={child} className={childClass(child)} />
  ));

  const body = (
    <div
      style={{
        ...ground?.style,
        borderRadius: radius(block.corners),
        boxShadow: shadow(block.shadow),
      }}
      className={[
        'min-w-0',
        isPlaced ? `flex flex-col ${PLACES[block.place ?? 'middle']}` : layout,
        padding,
        widthClass,
        ground || block.corners || block.overlap ? 'relative isolate' : '',
        block.corners || ground?.picture ? 'overflow-clip' : '',
        block.border ? 'border-outline-variant border' : '',
        height ? HEIGHTS[height] : '',
        placeClass,
        block.overlap ? `z-10 ${OVERLAPS[block.overlap]}` : '',
        className,
      ].join(' ')}
    >
      {ground?.picture ? (
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
          <SitePicture
            name={ground.picture.name}
            alt=""
            fit="cover"
            className="absolute! inset-0 h-full w-full"
          />
          {ground.picture.dim ? (
            <div
              data-dim={ground.picture.dim}
              className={`absolute inset-0 ${ground.picture.veil ? '' : 'site-veil'}`}
              style={{ backgroundColor: ground.picture.veil }}
            />
          ) : null}
        </div>
      ) : null}
      {color?.pattern ? <PatternArt pattern={color.pattern} className="opacity-[0.07]" /> : null}
      <LinesContext.Provider value={inner}>
        <EdgeContext.Provider value={bare}>
          {isPlaced ? <div className={`w-full ${layout}`}>{drawn}</div> : drawn}
        </EdgeContext.Provider>
      </LinesContext.Provider>
    </div>
  );

  return atEdge && width && width !== 'full' ? <div className="w-full px-5">{body}</div> : body;
};

const Details = ({ block }: { block: DetailsBlock }) => {
  const { site } = useSite();
  return (
    <details className="border-outline-variant group border-b">
      <summary
        className={`flex cursor-pointer list-none items-center gap-4 py-4 text-start text-lg [&::-webkit-details-marker]:hidden ${
          site.style.headingFont ? HEADING_CLASS : 'font-medium'
        } ${FOCUS}`}
      >
        <span className="min-w-0 grow">{block.title}</span>
        <Chevron
          aria-hidden
          className="h-3 w-3 shrink-0 rotate-90 opacity-60 transition-transform duration-200 group-open:-rotate-90 motion-reduce:transition-none"
        />
      </summary>
      <div className="flex max-w-2xl flex-col gap-4 pb-6 text-start">
        {block.blocks.map((child, index) => (
          <BlockView key={index} block={child} className="w-full" />
        ))}
      </div>
    </details>
  );
};
