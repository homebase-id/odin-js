import { Children, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  type ChannelDefinitionVm,
  flattenInfinteData,
  HOME_ROOT_PATH,
  ImageLightbox,
  listedCaption,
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
import { socialLabel } from '../cards/parts/socialLabel';
import type { CardPost } from '../cards/useCardData';
import { useFollowLink } from '../components/ConnectionActions/FollowLink/FollowLink';
import { BetterLink, useAllLinks } from '../components/ui/Layout/Links/Links';
import { loadNearEnd } from '../hooks/moved/loadNearEnd';
import { useFirstPosts } from '../hooks/posts/useFirstPosts';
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
import { useBannerSource, usePhotoSource } from './sitePictures';
import { type ListBlock, MAX_LIMIT, readLink, type Size } from './siteFormat';
import {
  BOX_ALIGN,
  buttonLook,
  COLUMNS,
  FOCUS,
  GAPS,
  HEADING_CLASS,
  HEADING_SIZES,
  JUSTIFY,
  JUSTIFY_SAFE,
  lines,
  SELF,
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
  const name = useSiteData().data?.owner?.displayName;
  const [isOpen, setIsOpen] = useState(false);
  if (!source?.fileId || !source.fileKey) return null;
  const { size, shape, overlap } = block;
  return (
    <>
      <button
        type="button"
        aria-label={name ? `${t('Open photo')}: ${name}` : t('Open photo')}
        onClick={() => setIsOpen(true)}
        className={`bg-background relative z-10 block cursor-zoom-in overflow-hidden ${PHOTO_SHAPES[shape]} ${FOCUS} ${
          size === 'full'
            ? 'mx-auto w-full max-w-lg lg:max-w-none'
            : `${PHOTO_SIZES[size]} ${overlap ? `${HALF_UP[size]} border-page-background border-4` : ''}`
        }`}
      >
        <SitePicture
          name="photo"
          alt={name ?? ''}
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
          alt={name}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </>
  );
};

export const Banner = () =>
  useBannerSource() ? (
    <div className="bg-secondary relative min-h-40 w-full">
      <SitePicture name="banner" alt="" fit="cover" className="max-h-[35rem] w-full" />
    </div>
  ) : null;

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
  const { self } = useAlign();
  const summary = block.include.includes('summary') && data?.bioSummary?.body;
  const full = block.include.includes('full') && data?.bioData?.body;
  if (!summary && !full) return null;
  return (
    <div className={`flex max-w-2xl flex-col gap-5 ${self}`}>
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

// Classes that line a list up as the container it is in
const useAlign = () => {
  const around = useContext(LinesContext);
  return {
    self: `w-full ${lines(SELF, around)}`,
    items: lines(BOX_ALIGN, around),
    justify: lines(JUSTIFY, around),
    safe: lines(JUSTIFY_SAFE, around),
  };
};

// For a list that has something to show
const Titled = ({ block, children }: List & { children: ReactNode }) => {
  const { items } = useAlign();
  return block.title ? (
    <div className="flex flex-col gap-6">
      <h2 className={`${HEADING_CLASS} ${HEADING_SIZES.large} ${items}`}>{block.title}</h2>
      {children}
    </div>
  ) : (
    children
  );
};

const useItemTag = (block: ListBlock) => `h${useRank(block)}` as const;

const gapOf = ({ space }: ListBlock) => (space ? GAPS[space] : '');
const gridOf = (block: ListBlock) =>
  `grid ${block.columns ? COLUMNS[block.columns] : ''} ${gapOf(block)}`;

// The owner's address as they typed it, without its https too; undefined when there is nothing to open at it
const ownAddress = (link: string | undefined) => {
  const address = link?.trim();
  if (!address || isScriptLink(address)) return undefined;
  if (/^https?:/i.test(address)) return readLink(address, []);
  // Another app's (mailto:, whatsapp:), or a page of this host. With a dot before the colon it is a host and its port.
  if (/^([a-z][a-z\d+-]*:|\/(?![/\\]))/i.test(address)) return address;
  return readLink(`https://${address}`, []);
};

export const ExperienceList = ({ block }: List) => {
  const { data } = useBiography();
  const Tag = useItemTag(block);
  const rank = useRank(block) + 1;
  const { self, items: lined } = useAlign();
  const items = data?.experience?.slice(0, block.limit);
  if (!items?.length) return null;
  return (
    <Titled block={block}>
      {block.look === 'list' ? (
        <ul
          className={`divide-outline-variant border-outline-variant flex max-w-2xl flex-col divide-y border-y ${self}`}
        >
          {items.map((item) => (
            <li key={item.id} className={`flex flex-col gap-1 py-5 ${lined}`}>
              <Tag className={`${HEADING_CLASS} text-xl leading-snug`}>{item.title}</Tag>
              <ProfileText text={item.body} rank={rank} className="text-muted-foreground" />
              <ExperienceLink link={ownAddress(item.link)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className={`${block.columns === 1 ? `max-w-2xl ${self}` : ''} ${gridOf(block)}`}>
          {items.map(({ id, title, body, link, ...image }) => {
            const address = ownAddress(link);
            // The card names the host of its link, so it only takes one that has a host
            const isWeb = !!address && /^https?:/.test(address);
            return (
              <ExperienceBlock
                key={id}
                {...image}
                title={title}
                link={isWeb ? address : undefined}
                titleAs={Tag}
                className="rounded-2xl! border-outline-variant py-6! border text-start"
              >
                <ProfileText text={body} rank={rank} className="leading-relaxed" />
                {isWeb ? null : <ExperienceLink link={address} />}
              </ExperienceBlock>
            );
          })}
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
  const { justify } = useAlign();
  const socials = data
    ?.filter((social) => !!social.link && !isScriptLink(social.link))
    .slice(0, block.limit);
  if (!socials?.length) return null;
  return (
    <Titled block={block}>
      <ul
        className={`flex flex-wrap ${justify} ${block.look === 'icons' ? '-mx-2.5' : gapOf(block)}`}
      >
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
  const { self, justify } = useAlign();
  const all = useAllLinks({
    own: block.include?.includes('own'),
    social: block.include?.includes('social'),
  });
  const links = all
    ?.map((link) => ({ ...link, link: link.copyText ? '' : ownAddress(link.link) }))
    .filter((link) => link.copyText || link.link)
    .slice(0, block.limit);
  if (!links?.length) return null;
  const stacked = !!block.columns;
  const look =
    block.look === 'list'
      ? {
          className: `relative flex min-h-11 w-full items-center gap-3 border-b border-outline-variant py-4 text-lg transition-colors hover:text-primary ${justify} ${FOCUS}`,
        }
      : buttonLook(site.style, block.outlined, stacked ? 'flex! w-full text-start' : '');
  return (
    <Titled block={block}>
      <ul
        className={
          stacked
            ? `max-w-2xl ${self} ${gridOf(block)}`
            : block.look === 'list'
              ? `flex max-w-2xl flex-col ${self}`
              : `flex flex-wrap ${justify} ${gapOf(block)}`
        }
      >
        {links.map((link, index) => (
          <li key={index} className="min-w-0">
            <BetterLink
              icon={link.icon}
              link={link.link ?? ''}
              copyText={link.copyText}
              look={look}
            >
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

type Answer = boolean | undefined;
// Asks with a hook, so that how many are asked can differ from page to page
const Ask = ({ use, children }: { use: () => Answer; children: (answer: Answer) => ReactNode }) =>
  children(use());

// The channels for which `use` says yes, and whether every answer is in
const ChannelsThat = ({
  use,
  channels: [channel, ...rest],
  found = [],
  isKnown = true,
  children,
}: {
  use: (channel: Channel) => Answer;
  channels: Channel[];
  found?: Channel[];
  isKnown?: boolean;
  children: (found: Channel[], isKnown: boolean) => ReactNode;
}): ReactNode =>
  channel ? (
    <Ask key={channel.fileId} use={() => use(channel)}>
      {(answer) => (
        <ChannelsThat
          use={use}
          channels={rest}
          found={answer ? [...found, channel] : found}
          isKnown={isKnown && answer !== undefined}
        >
          {children}
        </ChannelsThat>
      )}
    </Ask>
  ) : (
    children(found, isKnown)
  );

export const ChannelList = ({ block }: List) => {
  const all = useSiteChannels(block.include);
  // Every channel as a list is to choose from, next to posts; with one channel there is no choice
  const isChoice = block.look === 'list' && !block.include && !block.limit;
  if (!all) return null;
  return (
    <ChannelsThat use={useIsChannelShown} channels={all}>
      {(found) =>
        found.length > (isChoice ? 1 : 0) ? (
          <Channels block={block} channels={found.slice(0, block.limit)} />
        ) : null
      }
    </ChannelsThat>
  );
};

const Channels = ({ block, channels }: List & { channels: Channel[] }) => {
  const Tag = useItemTag(block);
  const { justify, safe } = useAlign();
  return (
    <Titled block={block}>
      {block.look === 'list' ? (
        <ul
          className={`lg:divide-outline-variant lg:border-outline-variant lg:bg-background -mx-5 flex gap-2 overflow-x-auto px-5 py-1 lg:mx-0 lg:flex-col lg:gap-0 lg:divide-y lg:rounded-2xl lg:border lg:p-0 lg:text-start ${safe}`}
        >
          {channels.map((channel) => (
            <ChannelItem key={channel.fileId} channel={channel} Tag={Tag} />
          ))}
        </ul>
      ) : block.look === 'buttons' ? (
        <ul className={`flex flex-wrap ${justify} ${gapOf(block)}`}>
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

type Section = 'connections' | 'following';
const no = () => false;
export const ConnectionList = ({ block }: List) => {
  const include = (block.include ?? []) as Section[];
  return (
    <Ask use={include.includes('connections') ? useHasConnections : no}>
      {(connections) => (
        <Ask use={include.includes('following') ? useHasFollowing : no}>
          {(following) => <ConnectionSections block={block} has={{ connections, following }} />}
        </Ask>
      )}
    </Ask>
  );
};

const ConnectionSections = ({ block, has }: List & { has: Record<Section, Answer> }) => {
  // One that isn't known yet draws its own placeholder, but a title waits for something to stand above
  const shown = (Object.keys(has) as Section[]).filter((section) =>
    block.title ? has[section] : has[section] !== false
  );
  if (!shown.length)
    return block.title ? null : <SubtleMessage>{t('No connections')}</SubtleMessage>;
  return (
    <Titled block={block}>
      <Connections
        className="text-start"
        include={shown}
        gridClassName={gridOf(block)}
        limit={block.limit}
      />
    </Titled>
  );
};

type Post = HomebaseFile<PostContent>;

// Which posts a list has, told from their headers alone
const useWanted = ({ look, include }: ListBlock) => {
  const channels = useSiteChannels(include);
  const isOf = (channel: Channel, post: Post) =>
    stringGuidsEqual(
      channel.fileMetadata.appData.uniqueId,
      post.fileMetadata.appData.content.channelId
    );
  const hasContent = (post: Post) => {
    const caption = listedCaption(post.fileMetadata.appData.content);
    // A whole post can't be drawn without a caption, not even an empty one
    return look === 'list' && typeof caption !== 'string'
      ? false
      : !!caption?.trim() || !!postImage(post);
  };
  return {
    channels,
    // A single channel has a query of its own, once it is known which that is
    channelId: include?.length === 1 ? channels?.[0]?.fileMetadata.appData.uniqueId : undefined,
    isKnown: include?.length !== 1 || !!channels?.length,
    shows: (post: Post) =>
      hasContent(post) && (!include || !!channels?.some((channel) => isOf(channel, post))),
  };
};

const usePosts = (block: ListBlock, count: number, has: (post: Post) => boolean = () => true) => {
  const { channelId, isKnown, shows } = useWanted(block);
  const { posts } = useFirstPosts({
    channelId,
    enabled: isKnown,
    shows: (post) => shows(post) && has(post),
    count,
  });
  // Also a query that isn't enabled has what is cached: every channel's posts, as no channel is known
  return isKnown ? posts.slice(0, block.limit) : [];
};
// As many as the server sends with the page (odin-core PagePosts.cs)
const FIRST_OF_LIST = 10;
const FIRST_OF_ROW = 6;

export const PostList = ({ block }: List) => {
  const View = block.look === 'cards' ? PostCards : block.look === 'rows' ? PostRows : PostStream;
  return <View block={block} />;
};

const PostStream = ({ block }: List) => {
  const { channels, channelId, isKnown, shows } = useWanted(block);
  const posts = usePosts(block, Math.min(block.limit ?? FIRST_OF_LIST, FIRST_OF_LIST));
  const { self } = useAlign();
  if (block.title && !posts.length) return null;
  if (!isKnown) return channels ? <NoPosts /> : null;
  return (
    <Titled block={block}>
      <MainVerticalPosts
        isFarDown
        className={`max-w-3xl text-start ${self}`}
        channelId={channelId}
        shows={shows}
        limit={block.limit}
      />
    </Titled>
  );
};

const NoPosts = () => <SubtleMessage>{t('Nothing has been posted yet')}</SubtleMessage>;

const PostCards = ({ block }: List) => {
  const href = usePostHref();
  const Tag = useItemTag(block);
  const shown = usePosts(block, block.limit ?? MAX_LIMIT);
  if (!shown.length) return null;
  return (
    <Titled block={block}>
      <ul className={gridOf(block)}>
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
  const { data, hasNextPage, fetchNextPage } = usePostsInfinite({
    channelId: channel.fileMetadata.appData.uniqueId,
  });
  return {
    posts: flattenInfinteData<Post>(data).filter(shows),
    hasNextPage,
    loadMore: () => fetchNextPage({ cancelRefetch: false }),
  };
};

const PostRows = ({ block }: List) => {
  const { channels, shows } = useWanted(block);
  const useHasPosts = (channel: Channel) => {
    const { posts, isKnown } = useFirstPosts({
      channelId: channel.fileMetadata.appData.uniqueId,
      shows,
      count: Math.min(block.limit ?? FIRST_OF_ROW, FIRST_OF_ROW),
    });
    return posts.length > 0 || (isKnown ? false : undefined);
  };
  if (!channels) return null;
  return (
    <ChannelsThat use={useHasPosts} channels={channels}>
      {(found, isKnown) => {
        if (!found.length) return isKnown && !block.title ? <NoPosts /> : null;
        return (
          <Titled block={block}>
            <div className="flex flex-col gap-12">
              {found.map((channel) => (
                <PostRow key={channel.fileId} channel={channel} block={block} shows={shows} />
              ))}
            </div>
          </Titled>
        );
      }}
    </ChannelsThat>
  );
};

const PostRow = ({
  channel,
  block,
  shows,
}: List & { channel: Channel; shows: (post: Post) => boolean }) => {
  const { posts: loaded, hasNextPage, loadMore } = useChannelPosts(channel, shows);
  const posts = loaded.slice(0, block.limit ?? MAX_LIMIT);
  const hasMore = hasNextPage && posts.length < (block.limit ?? MAX_LIMIT);
  const href = usePostHref();
  const rank = useRank(block);
  const Title = `h${rank}` as const;
  const Tag = `h${rank + 1}` as ItemTag;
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
      <Scroller
        label={channel.fileMetadata.appData.content.name}
        loadMore={hasMore ? loadMore : undefined}
      >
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
const Scroller = ({
  label,
  loadMore,
  children,
}: {
  label: string;
  /** While there are more than it has; asked for when the visitor comes near its end */
  loadMore?: () => Promise<unknown>;
  children: ReactNode;
}) => {
  const list = useRef<HTMLUListElement>(null);
  const { safe } = useAlign();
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
  // What the row holds is no part of its own size
  useEffect(measure, [Children.count(children)]);
  const onScroll = () => {
    measure();
    if (list.current) loadNearEnd(list.current, loadMore);
  };
  const scroll = async (pages: number) => {
    const el = list.current;
    if (!el) return;
    if (pages > 0) await loadNearEnd(el, loadMore);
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
        onScroll={onScroll}
        className={`-mx-5 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 ${safe}`}
      >
        {children}
      </ul>
      {button(-1, ends.start)}
      {button(1, ends.end && !loadMore)}
    </div>
  );
};

const LINE = 15;
const pictureOf = (post: Post) =>
  post.fileMetadata.appData.content.primaryMediaFile?.type?.startsWith('video')
    ? undefined
    : postImage(post);
export const PictureList = ({ block }: List) => {
  const href = usePostHref();
  const shown = usePosts(block, block.limit ?? MAX_LIMIT, (post) => !!pictureOf(post)).map(
    (post) => ({ ...cardPost(post, href(post)), image: pictureOf(post)! })
  );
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
      <ul className={`flex flex-wrap ${gapOf(block)}`}>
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
