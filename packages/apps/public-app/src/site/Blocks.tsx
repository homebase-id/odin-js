import { createContext, type CSSProperties, useContext, type FC } from 'react';
import type { Background, Block, ContainerBlock, DetailsBlock, Space } from './siteFormat';
import { isContainer } from './siteFormat';
import { PatternArt } from '../cards/parts/Background';
import { Chevron } from '@homebase-id/common-app/icons';
import { AT_START, LinesContext, useSite } from './SiteContext';
import { isSized, partWidths, rowParts } from './rowParts';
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
  SELF,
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

// Whether the page's edge is still bare, so a part of page width has to keep off it itself
const EdgeContext = createContext(false);

export const BlockView = ({
  block,
  className,
  style,
}: {
  block: Block;
  className?: string;
  style?: CSSProperties;
}) => {
  if (isContainer(block))
    return <Container block={block} place="inside" className={className} style={style} />;
  const View = VIEWS[block.kind];
  return (
    <div style={style} className={`${className ?? ''} min-w-0 empty:hidden`}>
      <View block={block} />
    </div>
  );
};

// A row stands side by side from this size of screen on, below each other before it
const SIDE_BY_SIDE = {
  md: {
    row: 'md:flex-row md:flex-wrap',
    reverse: 'md:flex-row-reverse md:justify-end md:flex-wrap',
    text: 'md:text-start',
    share: 'w-full md:w-(--part-md) md:flex-none lg:w-(--part-lg)',
    content: 'md:w-auto md:max-w-(--part-md) md:flex-none lg:max-w-(--part-lg)',
    rest: 'w-full md:w-auto md:min-w-[min(7.5rem,100%)] md:flex-1',
    fixed: 'max-w-full shrink-0',
  },
  lg: {
    row: 'lg:flex-row lg:flex-wrap',
    reverse: 'lg:flex-row-reverse lg:justify-end lg:flex-wrap',
    text: 'lg:text-start',
    share: 'w-full lg:w-(--part-lg) lg:flex-none',
    content: 'lg:w-auto lg:max-w-(--part-lg) lg:flex-none',
    rest: 'w-full lg:w-auto lg:min-w-[min(7.5rem,100%)] lg:flex-1',
    fixed: 'max-w-full shrink-0',
  },
};
const OPPOSITE = { start: 'end', center: 'center', end: 'start' } as const;

export const Container = ({
  block,
  place,
  room = 'medium',
  className = '',
  style,
}: {
  block: ContainerBlock;
  place: 'edge' | 'page' | 'inside';
  room?: Space;
  className?: string;
  style?: CSSProperties;
}) => {
  const hasPicture = useHasPicture();
  const outer = useContext(LinesContext);
  const atEdge = useContext(EdgeContext);
  const { kind, align, space = 'medium', background, height } = block;
  // Without the owner's pictures that aren't there, so the others get their room
  const blocks = block.blocks.filter(
    (child) =>
      (child.kind !== 'photo' || hasPicture('photo')) &&
      (child.kind !== 'picture' || hasPicture(child.picture))
  );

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
  // Small blocks leave room for others sooner, but not for many
  const isEarly = blocks.length < 4 && blocks.some(isSized);
  const at = kind === 'row' && !wraps ? (isEarly ? 'md' : 'lg') : undefined;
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

  const partsOfRow = side ? rowParts(blocks) : [];
  const childProps = (child: Block, index: number) => {
    if (kind === 'grid') return {};
    if (wraps)
      return { className: child.kind === 'follow' || child.kind === 'button' ? 'max-sm:grow' : '' };
    if (!side) return { className: isSized(child) ? 'max-w-full shrink-0' : 'w-full' };
    const part = partsOfRow[index];
    if (!('part' in part)) return { className: side[part.as] };
    const [md, lg] = partWidths(blocks, space, part.part);
    return {
      // Below the others a small block is as wide as what is in it, a box as wide as the row
      className: `${isSized(child) ? 'max-w-full' : 'w-full'} ${side[part.as]}`,
      style: { '--part-md': md, '--part-lg': lg } as CSSProperties,
    };
  };

  const width = place === 'page' ? (block.width ?? 'page') : block.width;
  const centred = place === 'page' || atEdge || width === 'page';
  const widthClass = width && `w-full ${WIDTHS[width]} ${centred ? 'mx-auto' : lines(SELF, outer)}`;

  // In a box the blocks have the height to themselves; the others are placed in it as a whole
  const isPlaced = !!height && kind !== 'box';
  const placeClass = height && kind === 'box' ? PLACES[block.place ?? 'middle'] : '';
  const drawn = blocks.map((child, index) => (
    <BlockView key={index} block={child} {...childProps(child, index)} />
  ));

  // Room at the edge of the page goes round it, and then that is what the container around it places
  const isPadded = atEdge && width && width !== 'full';
  const body = (
    <div
      style={{
        ...(isPadded ? {} : style),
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
        isPadded ? '' : className,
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

  return isPadded ? (
    <div style={style} className={`w-full min-w-0 px-5 ${className}`}>
      {body}
    </div>
  ) : (
    body
  );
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
        <LinesContext.Provider value={AT_START}>
          {block.blocks.map((child, index) => (
            <BlockView key={index} block={child} className="w-full" />
          ))}
        </LinesContext.Provider>
      </div>
    </details>
  );
};
