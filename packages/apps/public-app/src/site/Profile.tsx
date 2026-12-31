import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  BLOG_POST_INFIITE_PAGE_SIZE,
  type ChannelDefinitionVm,
  flattenInfinteData,
  HOME_ROOT_PATH,
  ImageLightbox,
  OwnerName,
  SubtleMessage,
  t,
  useBiography,
  useChannels,
  useDotYouClientContext,
  usePostsInfinite,
  useSiteData,
  useSocials,
} from '@homebase-id/common-app';
import { Arrow, Check, Feed } from '@homebase-id/common-app/icons';
import type { HomebaseFile } from '@homebase-id/js-lib/core';
import { stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import type { PostContent } from '@homebase-id/js-lib/public';
import { CardImg } from '../cards/parts/CardImg';
import { cardPost, formatPostDate, postDate, postImage, usePostHref } from '../cards/parts/posts';
import { isScriptLink } from '../cards/parts/linkMark';
import { socialLabel } from '../cards/parts/Socials';
import type { CardPost } from '../cards/useCardData';
import { useFollowLink } from '../components/ConnectionActions/FollowLink/FollowLink';
import { BetterLink, useAllLinks } from '../components/ui/Layout/Links/Links';
import { ExperienceBlock } from '../templates/Home/Common/About/About';
import { useIsChannelShown } from '../templates/Home/Common/ChannelTeaser/ChannelTeaser';
import Connections, {
  useHasConnections,
  useHasFollowing,
} from '../templates/Home/Common/Connections/Connections';
import { MainVerticalPosts } from '../templates/Home/Common/Posts/VerticalPosts';
import type { Leaf } from './Content';
import { ProfileText } from './RichText';
import { LinesContext, useRank, useSite } from './SiteContext';
import { SitePicture } from './SitePicture';
import { usePhotoSource } from './sitePictures';
import { profileNodes } from './richTextNodes';
import { type ListBlock, readLink, type Size, type Space } from './siteFormat';
import {
  buttonLook,
  COLUMNS,
  FOCUS,
  GAPS,
  HEADING_CLASS,
  HEADING_SIZES,
  JUSTIFY,
  lines,
} from './siteLook';

const NAME_SIZES: Record<string, Size> = { title: 'large', section: 'large', small: 'small' };
export const Name = ({ block }: Leaf<'name'>) => {
  const rank = useRank(block);
  const Tag = block.level === 'small' ? 'p' : (`h${rank}` as const);
  return (
    <Tag className={`${HEADING_CLASS} ${HEADING_SIZES[block.size ?? NAME_SIZES[block.level]]}`}>
      <OwnerName />
    </Tag>
  );
};

const PHOTO_SIZES = {
  small: 'h-14 w-14',
  medium: 'h-28 w-28 sm:h-32 sm:w-32',
  large: 'h-36 w-36 sm:h-48 sm:w-48',
};
const HALF_UP = { small: '-mt-11', medium: '-mt-18 sm:-mt-20', large: '-mt-24 sm:-mt-28' };
const PHOTO_SHAPES = { circle: 'rounded-full', square: '', rounded: 'rounded-2xl' };

export const Photo = ({ block }: Leaf<'photo'>) => {
  const source = usePhotoSource();
  const [isOpen, setIsOpen] = useState(false);
  if (!source?.fileId || !source.fileKey) return null;
  const { size, shape, overlap } = block;
  return (
    <>
      <button
        type="button"
        aria-label={t('Open photo')}
        onClick={() => setIsOpen(true)}
        className={`bg-background relative z-10 block cursor-zoom-in overflow-hidden ${PHOTO_SHAPES[shape]} ${FOCUS} ${
          size === 'full'
            ? 'mx-auto w-full max-w-lg lg:max-w-none'
            : `${PHOTO_SIZES[size]} ${overlap ? `${HALF_UP[size]} border-page-background border-4` : ''}`
        }`}
      >
        <SitePicture
          name="photo"
          alt=""
          fit="cover"
          className={size === 'full' ? 'aspect-square w-full' : 'h-full w-full'}
        />
      </button>
      {isOpen ? (
        <ImageLightbox
          targetDrive={source.targetDrive}
          fileId={source.fileId}
          fileKey={source.fileKey}
          lastModified={source.lastModified}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </>
  );
};

export const Banner = () => (
  <div className="bg-secondary relative min-h-40 w-full">
    <SitePicture name="banner" alt="" fit="cover" className="max-h-[35rem] w-full" />
  </div>
);

export const Status = () => {
  const status = useSiteData().data?.owner?.status;
  return status ? <p className="text-muted-foreground text-pretty">{status}</p> : null;
};

export const Follow = () => {
  const { isOwner, isFollowing, href } = useFollowLink();
  const { site } = useSite();
  if (isOwner) return null;
  const Icon = isFollowing ? Check : Feed;
  return (
    <a href={href} {...buttonLook(site.style, isFollowing, 'justify-center max-sm:w-full')}>
      {isFollowing ? t('Following') : t('Follow')}
      <Icon className="h-5 w-5" />
    </a>
  );
};

export const Bio = ({ block }: Leaf<'bio'>) => {
  const { data } = useBiography();
  const rank = useRank(block);
  const summary = block.include.includes('summary') && data?.bioSummary?.body;
  const full = block.include.includes('full') && data?.bioData?.body;
  if (!summary && !full) return null;
  return (
    <div className="flex max-w-2xl flex-col gap-5 text-start">
      {summary ? (
        <p className="text-pretty text-lg leading-relaxed sm:text-xl sm:leading-relaxed">
          {summary}
        </p>
      ) : null}
      {full ? (
        <ProfileText
          text={full}
          rank={rank}
          className="text-muted-foreground text-pretty leading-relaxed"
        />
      ) : null}
    </div>
  );
};

type List = { block: ListBlock };

// A list with its title, which is only there when the list has something
const Titled = ({ block, has = true, children }: List & { has?: boolean; children: ReactNode }) =>
  block.title && has ? (
    <div className="flex flex-col gap-6">
      <h2 className={`${HEADING_CLASS} ${HEADING_SIZES.large}`}>{block.title}</h2>
      {children}
    </div>
  ) : (
    children
  );

const useItemTag = (block: ListBlock) => `h${useRank(block)}` as const;

const gridOf = ({ columns, space }: ListBlock, otherwise: Space = 'small') =>
  `grid ${columns ? COLUMNS[columns] : ''} ${GAPS[space ?? otherwise]}`;

// An address as people type it, without its https too; undefined when there is nothing to open at it
const webAddress = (link: string | undefined) =>
  link && readLink(/^https?:/i.test(link.trim()) ? link : `https://${link.trim()}`, []);

export const ExperienceList = ({ block }: List) => {
  const { data } = useBiography();
  const Tag = useItemTag(block);
  const items = data?.experience?.slice(0, block.limit);
  if (!items?.length) return null;
  return (
    <Titled block={block}>
      {block.look === 'list' ? (
        <ul className="divide-outline-variant border-outline-variant flex max-w-2xl flex-col divide-y border-y">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 py-5">
              <Tag className={`${HEADING_CLASS} text-xl leading-snug`}>{item.title}</Tag>
              <ProfileText text={item.body} rank={3} className="text-muted-foreground" />
              <ExperienceLink link={webAddress(item.link)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className={`${block.columns === 1 ? 'max-w-2xl' : ''} ${gridOf(block)}`}>
          {items.map(({ id, title, body, link, imageFileId, imageFileKey, lastModified }) => (
            <ExperienceBlock
              key={id}
              {...{ title, imageFileId, imageFileKey, lastModified }}
              body={typeof body === 'string' ? body : profileNodes(body)}
              link={webAddress(link)}
              titleAs={Tag}
              className="rounded-2xl! border-outline-variant py-6! border text-start"
            />
          ))}
        </div>
      )}
    </Titled>
  );
};

const ExperienceLink = ({ link }: { link?: string }) =>
  link ? (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className={`text-primary group flex w-fit items-center gap-2 py-2 font-medium ${FOCUS}`}
    >
      {t('Link')}
      <Arrow aria-hidden className={`${ARROW} text-primary!`} />
    </a>
  ) : null;

export const SocialList = ({ block }: List) => {
  const { data } = useSocials();
  const { site } = useSite();
  const socials = data
    ?.filter((social) => !!social.link && !isScriptLink(social.link))
    .slice(0, block.limit);
  if (!socials?.length) return null;
  return (
    <Titled block={block}>
      <ul className={`flex flex-wrap ${block.look === 'icons' ? '-mx-2.5' : GAPS.small}`}>
        {socials.map((social) => (
          <li key={social.link} className="max-w-full">
            <a
              href={social.link}
              target="_blank"
              rel="noopener noreferrer"
              {...(block.look === 'icons'
                ? {
                    'aria-label': socialLabel(social),
                    className: `flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground ${FOCUS}`,
                  }
                : buttonLook(site.style, block.outlined))}
            >
              <social.icon className="h-5 w-5 shrink-0" />
              {block.look === 'icons' ? null : social.children}
            </a>
          </li>
        ))}
      </ul>
    </Titled>
  );
};

export const LinkList = ({ block }: List) => {
  const { site } = useSite();
  const justify = lines(JUSTIFY, useContext(LinesContext));
  const all = useAllLinks({
    own: block.include?.includes('own'),
    social: block.include?.includes('social'),
  });
  const links = all?.filter((link) => !isScriptLink(link.link)).slice(0, block.limit);
  if (!links?.length) return null;
  const stacked = !!block.columns;
  const look =
    block.look === 'list'
      ? {
          className: `relative flex min-h-11 items-center gap-3 border-b border-outline-variant py-4 text-lg transition-colors hover:text-primary ${FOCUS}`,
        }
      : buttonLook(site.style, block.outlined, stacked ? 'flex! w-full text-start' : '');
  return (
    <Titled block={block}>
      <ul
        className={
          stacked
            ? `max-w-2xl ${gridOf(block)}`
            : block.look === 'list'
              ? 'flex max-w-2xl flex-col'
              : `flex flex-wrap ${justify} ${GAPS[block.space ?? 'small']}`
        }
      >
        {links.map((link, index) => (
          <li key={index} className="min-w-0">
            <BetterLink icon={link.icon} link={link.link} copyText={link.copyText} look={look}>
              {link.children}
            </BetterLink>
          </li>
        ))}
      </ul>
    </Titled>
  );
};

type Channel = HomebaseFile<ChannelDefinitionVm>;

const useSiteChannels = (include?: string[]) => {
  const client = useDotYouClientContext();
  const { data } = useChannels({
    isAuthenticated: client.isAuthenticated(),
    isOwner: client.isOwner(),
  });
  return include
    ? data?.filter((channel) => include.includes(channel.fileMetadata.appData.content.slug))
    : data;
};
const channelHref = (channel: Channel) =>
  `${HOME_ROOT_PATH}posts/${channel.fileMetadata.appData.content.slug ?? '#'}`;

// Asks with a hook, so that how many are asked can differ from page to page
const Ask = ({ use, children }: { use: () => boolean; children: (yes: boolean) => ReactNode }) =>
  children(use());

// The channels for which `use` says yes
const ChannelsThat = ({
  use,
  channels: [channel, ...rest],
  found = [],
  children,
}: {
  use: (channel: Channel) => boolean;
  channels: Channel[];
  found?: Channel[];
  children: (found: Channel[]) => ReactNode;
}): ReactNode =>
  channel ? (
    <Ask key={channel.fileId} use={() => use(channel)}>
      {(yes) => (
        <ChannelsThat use={use} channels={rest} found={yes ? [...found, channel] : found}>
          {children}
        </ChannelsThat>
      )}
    </Ask>
  ) : (
    children(found)
  );

export const ChannelList = ({ block }: List) => {
  const all = useSiteChannels(block.include)?.slice(0, block.limit);
  // Every channel as a list is to choose from, next to posts; with one channel there is no choice
  const isChoice = block.look === 'list' && !block.include && !block.limit;
  if (!all?.length || (isChoice && all.length === 1)) return null;
  return (
    <ChannelsThat use={useIsChannelShown} channels={all}>
      {(channels) => (channels.length ? <Channels block={block} channels={channels} /> : null)}
    </ChannelsThat>
  );
};

const Channels = ({ block, channels }: List & { channels: Channel[] }) => {
  const Tag = useItemTag(block);
  return (
    <Titled block={block}>
      {block.look === 'list' ? (
        <ul className="lg:divide-outline-variant lg:border-outline-variant lg:bg-background -mx-5 flex gap-2 overflow-x-auto px-5 py-1 lg:mx-0 lg:flex-col lg:gap-0 lg:divide-y lg:rounded-2xl lg:border lg:p-0">
          {channels.map((channel) => (
            <ChannelItem key={channel.fileId} channel={channel} Tag={Tag} />
          ))}
        </ul>
      ) : block.look === 'buttons' ? (
        <ul className={`flex flex-wrap ${GAPS[block.space ?? 'small']}`}>
          {channels.map((channel) => (
            <ChannelButton key={channel.fileId} channel={channel} outlined={block.outlined} />
          ))}
        </ul>
      ) : (
        <ul className={gridOf(block)}>
          {channels.map((channel) => (
            <ChannelCard key={channel.fileId} channel={channel} Tag={Tag} />
          ))}
        </ul>
      )}
    </Titled>
  );
};

type ItemTag = 'h1' | 'h2' | 'h3' | 'h4';

const ChannelItem = ({ channel, Tag }: { channel: Channel; Tag: ItemTag }) => {
  const { name, description } = channel.fileMetadata.appData.content;
  return (
    <li className="shrink-0">
      <Link
        to={channelHref(channel)}
        className={`border-outline-variant bg-background hover:bg-foreground/5 group flex min-h-11 items-center gap-4 rounded-full border px-5 py-2 transition-colors lg:rounded-none lg:border-0 lg:bg-transparent lg:py-4 ${FOCUS}`}
      >
        <span className="min-w-0 grow">
          <Tag className="font-medium">{name}</Tag>
          {description ? (
            <span className="text-muted-foreground hidden text-sm lg:block">{description}</span>
          ) : null}
        </span>
        <Arrow aria-hidden className={`${ARROW} hidden lg:block`} />
      </Link>
    </li>
  );
};

const ARROW =
  'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover:-translate-x-1';

const ChannelButton = ({ channel, outlined }: { channel: Channel; outlined?: boolean }) => {
  const { site } = useSite();
  return (
    <li className="max-w-full">
      <Link to={channelHref(channel)} {...buttonLook(site.style, outlined)}>
        {channel.fileMetadata.appData.content.name}
      </Link>
    </li>
  );
};

const CARD =
  'group flex h-full flex-col overflow-hidden rounded-2xl border border-outline-variant bg-background text-start text-foreground transition-shadow duration-200 hover:shadow-md motion-reduce:transition-none';

const ChannelCard = ({ channel, Tag }: { channel: Channel; Tag: ItemTag }) => {
  const { name, description } = channel.fileMetadata.appData.content;
  return (
    <li>
      <Link to={channelHref(channel)} className={`${CARD} gap-1 p-5 ${FOCUS}`}>
        <Tag className={`${HEADING_CLASS} text-xl leading-snug`}>{name}</Tag>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
        <span className="text-primary mt-auto flex items-center gap-2 pt-3 font-medium">
          {t('See all')}
          <Arrow aria-hidden className={`${ARROW} text-primary!`} />
        </span>
      </Link>
    </li>
  );
};

const no = () => false;
export const ConnectionList = ({ block }: List) => {
  const include = block.include as ('connections' | 'following')[] | undefined;
  return (
    <Ask use={include?.includes('connections') ? useHasConnections : no}>
      {(connections) => (
        <Ask use={include?.includes('following') ? useHasFollowing : no}>
          {(following) => (
            <Titled block={block} has={connections || following}>
              <Connections
                className="text-start"
                include={include}
                gridClassName={gridOf(block)}
                limit={block.limit}
              />
            </Titled>
          )}
        </Ask>
      )}
    </Ask>
  );
};

type Post = HomebaseFile<PostContent>;

/**
 * Which posts a list has: the ones of its channels, from the header alone, so without the ones that have nothing to say
 * or show there. A single channel is asked for on its own, known once the channels are.
 */
const useWanted = ({ include }: ListBlock) => {
  const channels = useSiteChannels(include);
  const single = include?.length === 1;
  const isOf = (channel: Channel, post: Post) =>
    stringGuidsEqual(
      channel.fileMetadata.appData.uniqueId,
      post.fileMetadata.appData.content.channelId
    );
  return {
    channels,
    channelId: single ? channels?.[0]?.fileMetadata.appData.uniqueId : undefined,
    isKnown: !single || !!channels?.length,
    shows: (post: Post) =>
      (!!post.fileMetadata.appData.content.caption?.trim() || !!postImage(post)) &&
      (!include || single || !!channels?.some((channel) => isOf(channel, post))),
  };
};

const usePosts = (block: ListBlock) => {
  const { channelId, isKnown, shows } = useWanted(block);
  const { data } = usePostsInfinite({ channelId, enabled: isKnown });
  return flattenInfinteData<Post>(data, BLOG_POST_INFIITE_PAGE_SIZE).filter(shows);
};

export const PostList = ({ block }: List) => {
  const View = block.look === 'cards' ? PostCards : block.look === 'rows' ? PostRows : PostStream;
  return <View block={block} />;
};

const PostStream = ({ block }: List) => {
  const { channels, channelId, isKnown, shows } = useWanted(block);
  const has = usePosts(block).length > 0;
  if (!isKnown) return channels ? <NoPosts /> : null;
  return (
    <Titled block={block} has={has}>
      <MainVerticalPosts
        className="max-w-3xl text-start"
        channelId={channelId}
        shows={(post) =>
          typeof post.fileMetadata.appData.content.caption === 'string' && shows(post)
        }
        limit={block.limit}
      />
    </Titled>
  );
};

const NoPosts = () => <SubtleMessage>{t('Nothing has been posted yet')}</SubtleMessage>;

const PostCards = ({ block }: List) => {
  const href = usePostHref();
  const Tag = useItemTag(block);
  const shown = usePosts(block).slice(0, block.limit);
  if (!shown.length) return null;
  return (
    <Titled block={block}>
      <ul className={gridOf(block, 'medium')}>
        {shown.map((post) => (
          <li key={post.fileId}>
            <PostCard post={cardPost(post, href(post))} Tag={Tag} />
          </li>
        ))}
      </ul>
    </Titled>
  );
};

const PostCard = ({ post, Tag }: { post: CardPost; Tag: ItemTag }) => (
  <Link to={post.href} className={`${CARD} ${FOCUS}`}>
    {post.image ? (
      <div className="relative aspect-[4/3] w-full overflow-hidden">
        <CardImg
          image={post.image}
          alt=""
          deferUntilNear
          className="absolute! inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      </div>
    ) : null}
    <div className="flex grow flex-col gap-2 p-5">
      {post.title ? (
        <Tag
          className={
            post.image
              ? `${HEADING_CLASS} line-clamp-3 text-lg leading-snug`
              : 'line-clamp-6 text-pretty text-xl leading-relaxed'
          }
        >
          {post.title}
        </Tag>
      ) : null}
      {post.excerpt ? (
        <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed">{post.excerpt}</p>
      ) : null}
      <time
        dateTime={postDate(post).toISOString()}
        className="text-muted-foreground mt-auto pt-2 text-sm"
      >
        {formatPostDate(postDate(post))}
      </time>
    </div>
  </Link>
);

const useChannelPosts = (channel: Channel, shows: (post: Post) => boolean) => {
  const { data, isFetched } = usePostsInfinite({
    channelId: channel.fileMetadata.appData.uniqueId,
  });
  const posts = flattenInfinteData<Post>(data, BLOG_POST_INFIITE_PAGE_SIZE).filter(shows);
  return { posts, isFetched };
};

const PostRows = ({ block }: List) => {
  const { channels, shows } = useWanted(block);
  const useHasPosts = (channel: Channel) => useChannelPosts(channel, shows).posts.length > 0;
  if (!channels?.length) return null;
  return (
    <ChannelsThat use={useHasPosts} channels={channels}>
      {(found) => (
        <Titled block={block} has={found.length > 0}>
          <div className="flex flex-col gap-12">
            {channels.map((channel, index) => (
              <PostRow
                key={channel.fileId}
                channel={channel}
                block={block}
                shows={shows}
                fallback={index === 0 ? <NoPosts /> : null}
              />
            ))}
          </div>
        </Titled>
      )}
    </ChannelsThat>
  );
};

const PostRow = ({
  channel,
  block,
  shows,
  fallback,
}: List & { channel: Channel; shows: (post: Post) => boolean; fallback: ReactNode }) => {
  const { posts: all, isFetched } = useChannelPosts(channel, shows);
  const posts = all.slice(0, block.limit);
  const href = usePostHref();
  const rank = useRank(block);
  const Title = `h${rank}` as const;
  const Tag = `h${rank + 1}` as ItemTag;
  if (!posts.length) return isFetched ? fallback : null;
  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between gap-6">
        <Title className={`${HEADING_CLASS} ${HEADING_SIZES.medium}`}>
          {channel.fileMetadata.appData.content.name}
        </Title>
        <Link
          to={channelHref(channel)}
          className={`text-primary group flex shrink-0 items-center gap-2 py-2 font-medium ${FOCUS}`}
        >
          {t('See all')}
          <Arrow aria-hidden className={`${ARROW} text-primary!`} />
        </Link>
      </div>
      <Scroller label={channel.fileMetadata.appData.content.name}>
        {posts.map((post) => (
          <li key={post.fileId} className="w-[72%] max-w-72 shrink-0 snap-start sm:w-64">
            <PostCard post={cardPost(post, href(post))} Tag={Tag} />
          </li>
        ))}
      </Scroller>
    </section>
  );
};

// A row that scrolls sideways; the arrows are for a mouse, a finger or the keyboard scrolls it without
const Scroller = ({ label, children }: { label: string; children: ReactNode }) => {
  const list = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const measure = () => {
    const el = list.current;
    if (!el) return;
    const at = Math.abs(el.scrollLeft);
    const start = at < 8;
    const end = at + el.clientWidth > el.scrollWidth - 8;
    setEnds((now) => (now.start === start && now.end === end ? now : { start, end }));
  };
  useEffect(() => {
    if (!list.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, []);
  const scroll = (pages: number) => {
    const el = list.current;
    if (!el) return;
    const forward = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: pages * forward * el.clientWidth * 0.8,
      behavior: calm ? 'auto' : 'smooth',
    });
  };
  const button = (pages: 1 | -1, hidden: boolean) => (
    <button
      type="button"
      onClick={() => scroll(pages)}
      aria-label={`${pages > 0 ? t('Next') : t('Previous')}: ${label}`}
      className={`border-outline-variant bg-background hover:bg-secondary absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border shadow-md ${FOCUS} ${
        pages > 0 ? '-end-3' : '-start-3'
      } ${hidden ? '' : 'sm:flex'}`}
    >
      <Arrow
        aria-hidden
        className={`h-4 w-4 ${pages > 0 ? 'rtl:rotate-180' : 'rotate-180 rtl:rotate-0'}`}
      />
    </button>
  );
  return (
    <div className="relative">
      <ul
        ref={list}
        onScroll={measure}
        className="-mx-5 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0"
      >
        {children}
      </ul>
      {button(-1, ends.start)}
      {button(1, ends.end)}
    </div>
  );
};

const LINE = 15;
export const PictureList = ({ block }: List) => {
  const href = usePostHref();
  const shown = usePosts(block)
    .flatMap((post) => {
      const isVideo = post.fileMetadata.appData.content.primaryMediaFile?.type?.startsWith('video');
      const image = isVideo ? undefined : postImage(post);
      return image ? [{ ...cardPost(post, href(post)), image }] : [];
    })
    .slice(0, block.limit);
  if (!shown.length) return null;

  const link = (post: (typeof shown)[number], className: string) => (
    <Link
      to={post.href}
      aria-label={post.title || t('Untitled')}
      className={`focus-visible:outline-offset-[-4px]! group relative block overflow-hidden ${FOCUS} ${className}`}
    >
      <CardImg
        image={post.image}
        alt=""
        deferUntilNear
        className="absolute! inset-0 h-full w-full transition-transform duration-700 group-hover:scale-[1.03] motion-reduce:transition-none"
      />
    </Link>
  );
  if (block.look === 'cards')
    return (
      <Titled block={block}>
        <ul className={gridOf(block)}>
          {shown.map((post) => (
            <li key={post.id}>{link(post, 'aspect-square')}</li>
          ))}
        </ul>
      </Titled>
    );
  // Rows of one height, every picture in its own shape; the last row isn't stretched
  return (
    <Titled block={block}>
      <ul className={`flex flex-wrap ${GAPS[block.space ?? 'small']}`}>
        {shown.map((post) => {
          const { pixelWidth, pixelHeight } = post.image.previewThumbnail ?? {};
          const ratio = pixelWidth && pixelHeight ? pixelWidth / pixelHeight : 1;
          return (
            <li
              key={post.id}
              style={{
                flexGrow: ratio * 10,
                flexBasis: `min(${ratio * LINE}rem, ${ratio * 34}vw)`,
                aspectRatio: ratio,
              }}
            >
              {link(post, 'h-full w-full')}
            </li>
          );
        })}
        <li aria-hidden className="h-0 grow-[1000]" />
      </ul>
    </Titled>
  );
};
