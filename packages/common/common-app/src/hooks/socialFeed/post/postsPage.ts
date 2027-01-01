import {
  DotYouClient,
  HomebaseFile,
  QueryBatchCollectionResponse,
  queryBatchCollection,
} from '@homebase-id/js-lib/core';
import { formatGuidId } from '@homebase-id/js-lib/helpers';
import {
  BlogConfig,
  dsrToListedPostFile,
  getChannelDefinitions,
  GetTargetDriveFromChannelId,
  PostContent,
  PostType,
  postTypeToDataType,
} from '@homebase-id/js-lib/public';
import { ChannelDefinitionVm } from '../channels/useChannels';
import { fetchCachedPublicChannels, queryBatchCachedCollection } from './cachedDataHelpers';

export const POSTS_PAGE_SIZE = 30;

type Post = HomebaseFile<PostContent>;
/** What there is of a channel after a page: posts that are loaded but not in it yet, and where to ask on from */
type Rest = { posts: Post[]; cursorState?: string; hasMore: boolean };
export type PostsRest = Record<string, Rest>;
/** Without a rest it is the last page */
export type PostsPage = { results: Post[]; cursorState: PostsRest | undefined };

const dateOf = ({ fileMetadata }: Post) => fileMetadata.appData.userDate || fileMetadata.created;
const byDate = (a: Post, b: Post) => dateOf(b) - dateOf(a);
const unlessDone = (rest: PostsRest) =>
  Object.values(rest).some(({ posts, hasMore }) => hasMore || posts.length) ? rest : undefined;

const queriesOf = (rest: PostsRest, postType?: PostType) =>
  Object.entries(rest).map(([name, { cursorState }]) => ({
    name,
    queryParams: {
      targetDrive: GetTargetDriveFromChannelId(name),
      dataType: postType ? [postTypeToDataType(postType)] : undefined,
      fileType: [BlogConfig.PostFileType],
    },
    resultOptions: {
      maxRecords: POSTS_PAGE_SIZE,
      cursorState,
      includeMetadataHeader: true,
      ordering: 'newestFirst' as const,
      sorting: 'userDate' as const,
    },
  }));

/** The posts of each channel in an answer, from their headers alone */
export const restOf = async (
  dotYouClient: DotYouClient,
  { results }: QueryBatchCollectionResponse,
  postType?: PostType
): Promise<PostsRest> =>
  Object.fromEntries(
    await Promise.all(
      results.map(async ({ name, searchResults, cursorState, hasMoreRows }) => {
        const drive = GetTargetDriveFromChannelId(name);
        const posts = await Promise.all(
          searchResults.map((dsr) => dsrToListedPostFile<PostContent>(dotYouClient, dsr, drive))
        );
        const isShown = (post: Post | null): post is Post =>
          !!post && (!postType || post.fileMetadata.appData.content.type === postType);
        return [
          formatGuidId(name),
          { posts: posts.filter(isShown), cursorState, hasMore: !!hasMoreRows },
        ] as const;
      })
    )
  );

/**
 * The newest posts of all channels together. One that is older than the oldest loaded of a channel with more waits, since
 * that channel can still have a newer one.
 */
export const takePage = (loaded: PostsRest): PostsPage => {
  const channels = Object.entries(loaded);
  const sureUntil = Math.max(
    ...channels
      .filter(([, { hasMore, posts }]) => hasMore && posts.length)
      .map(([, { posts }]) => Math.min(...posts.map(dateOf)))
  );
  const results = channels
    .flatMap(([, { posts }]) => posts)
    .filter((post) => dateOf(post) >= sureUntil)
    .sort(byDate)
    .slice(0, POSTS_PAGE_SIZE);
  const taken = new Set(results);
  const rest = channels.map(([id, channel]): [string, Rest] => [
    id,
    { ...channel, posts: channel.posts.filter((post) => !taken.has(post)) },
  ]);
  return { results, cursorState: unlessDone(Object.fromEntries(rest)) };
};

/** An answer that has the newest posts of its channels already, such as the page's: all of them are its first page */
export const firstPageOf = async (
  dotYouClient: DotYouClient,
  answer: QueryBatchCollectionResponse
): Promise<PostsPage> => {
  const loaded = await restOf(dotYouClient, answer);
  const rest = Object.entries(loaded).map(([id, channel]) => [id, { ...channel, posts: [] }]);
  return {
    results: Object.values(loaded)
      .flatMap(({ posts }) => posts)
      .sort(byDate),
    cursorState: unlessDone(Object.fromEntries(rest)),
  };
};

const unread: Rest = { posts: [], hasMore: true };

/** What the home page's cache has of the channels, for the first page of someone who isn't signed in */
const fetchCached = async (dotYouClient: DotYouClient, postType?: PostType) => {
  const channels = (await fetchCachedPublicChannels(dotYouClient)) ?? [];
  const onHomePage = channels.filter(
    ({ fileMetadata }) => fileMetadata.appData.content.showOnHomePage
  );
  const ids = onHomePage.map(({ fileMetadata }) => fileMetadata.appData.uniqueId as string);
  return restOf(
    dotYouClient,
    await queryBatchCachedCollection(
      dotYouClient,
      queriesOf(Object.fromEntries(ids.map((id) => [id, unread])))
    ),
    postType
  );
};

/** @param rest Of the page before; without it, it is the first */
export const fetchPostsPage = async ({
  dotYouClient,
  isAuthenticated,
  rest,
  channelId,
  postType,
  channels,
  includeHidden,
}: {
  dotYouClient: DotYouClient;
  isAuthenticated: boolean;
  rest?: PostsRest;
  /** Without one, those on the homepage */
  channelId?: string;
  postType?: PostType;
  channels?: HomebaseFile<ChannelDefinitionVm>[];
  includeHidden?: boolean;
}): Promise<PostsPage> => {
  const start = async (): Promise<PostsRest> => {
    const cached = isAuthenticated ? {} : await fetchCached(dotYouClient, postType);
    // None of the type in the cached ones can mean that they are further back
    const known = Object.entries(cached).filter(([, { posts }]) => posts.length);
    if (channelId) {
      const id = formatGuidId(channelId);
      return { [id]: known.find(([name]) => name === id)?.[1] ?? unread };
    }
    const published = isAuthenticated ? null : await fetchCachedPublicChannels(dotYouClient);
    const all = published ?? channels ?? (await getChannelDefinitions(dotYouClient));
    const shown = all.filter(
      ({ fileMetadata }) => includeHidden || fileMetadata.appData.content.showOnHomePage
    );
    const ids = shown.map(({ fileMetadata }) => formatGuidId(fileMetadata.appData.uniqueId));
    return Object.fromEntries(
      ids.map((id) => [id as string, known.find(([name]) => name === id)?.[1] ?? unread])
    );
  };

  const loaded = { ...(rest ?? (await start())) };
  for (;;) {
    const toAsk = Object.entries(loaded).filter(
      ([, channel]) => channel.hasMore && !channel.posts.length
    );
    if (!toAsk.length) return takePage(loaded);
    const queries = queriesOf(Object.fromEntries(toAsk), postType);
    Object.assign(
      loaded,
      await restOf(dotYouClient, await queryBatchCollection(dotYouClient, queries))
    );
  }
};
