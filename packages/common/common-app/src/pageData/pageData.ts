import { QueryClient } from '@tanstack/react-query';
import {
  DEFAULT_PAYLOAD_KEY,
  DotYouClient,
  HomebaseFile,
  NumberCursoredResult,
  QueryBatchCollectionResponse,
  QueryBatchResponseResult,
} from '@homebase-id/js-lib/core';
import { ActiveConnection } from '@homebase-id/js-lib/network';
import {
  ChannelDefinition,
  POST_FULL_TEXT_PAYLOAD_KEY,
  PostContent,
  SetFile,
  toPostFile,
} from '@homebase-id/js-lib/public';
import { fileHeaderQueryKey } from '@homebase-id/ui-lib';
import { biographyQueryKey, publishedBiography } from '../hooks/attributes/biography/useBiography';
import { linksQueryKey, publishedLinks } from '../hooks/attributes/links/useLinks';
import { publishedSocials, socialsQueryKey } from '../hooks/attributes/links/useSocials';
import { isSignedOut, PUBLIC_TOKEN_QUERY_KEY } from '../hooks/auth/isSignedOut';
import { setFirstConnections } from '../hooks/connections/useConnections';
import { FOLLOWING_QUERY_KEY } from '../hooks/follow/useFollowing';
import { publishedSiteData, SITE_DATA_QUERY_KEY } from '../hooks/siteData/useSiteData';
import { channelQueryKey } from '../hooks/socialFeed/channels/useChannel';
import {
  CHANNELS_QUERY_KEY,
  publishedChannels,
  toChannelVm,
} from '../hooks/socialFeed/channels/useChannels';
import { postQueryKey } from '../hooks/socialFeed/post/usePost';
import { firstPageOf } from '../hooks/socialFeed/post/postsPage';
import { hasPostsQueryKey, postsQueryKey } from '../hooks/socialFeed/post/usePostsInfinite';

/** A post or channel: its header, and the JSON of each payload its text is in, by key */
type PublicFile = { header: HomebaseFile<string>; payloads: Record<string, object> };

/** What the server sends with a page for it to be drawn from: each the answer the app would get by asking (odin-core PageAnswers.cs) */
export type PageData = {
  /** /cdn/sitedata.json */
  siteData?: unknown[];
  /** The newest posts of the channels on the homepage */
  posts?: QueryBatchCollectionResponse;
  /** As posts, of each channel the page shows by itself; one without any says whether there are */
  channelPosts?: QueryBatchCollectionResponse;
  channel?: PublicFile;
  post?: PublicFile;
  latestArticles?: QueryBatchResponseResult;
  connections?: NumberCursoredResult<ActiveConnection>;
  following?: { results: { odinId: string }[]; cursor: string };
  /** The visitor sent no sign-in cookie */
  isSignedOut?: boolean;
};

/** The page's data, once: what is asked for later is newer */
export const takePageData = (): PageData | undefined => {
  const element = document.getElementById('page-data');
  element?.remove();
  try {
    return element?.textContent ? JSON.parse(element.textContent) : undefined;
  } catch (e) {
    console.error('[pageData] not readable; the page asks for what it needs', e);
  }
};

/** All a post or channel says, or undefined when a payload with some of it isn't there */
const contentOf = <T extends object>({ header, payloads }: PublicFile): T | undefined => {
  const { appData, payloads: listed } = header.fileMetadata;
  const keys = [DEFAULT_PAYLOAD_KEY, POST_FULL_TEXT_PAYLOAD_KEY].filter((key) =>
    listed?.some((payload) => payload.key === key)
  );
  if (keys.some((key) => !payloads[key])) return;
  return Object.assign(JSON.parse(appData.content || '{}'), ...keys.map((key) => payloads[key]));
};

/** Puts the data of the page at `path` where the hooks look first; someone signed in can see more, and asks for it */
export const seedPageData = async (
  queryClient: QueryClient,
  dotYouClient: DotYouClient,
  data: PageData,
  path: string
) => {
  const siteData = data.siteData && (await SetFile(dotYouClient, 'sitedata.json', data.siteData));
  if (!isSignedOut(dotYouClient)) return;

  const host = dotYouClient.getHostIdentity();
  const set = (queryKey: unknown[], value: unknown) => queryClient.setQueryData(queryKey, value);

  if (data.isSignedOut) set(PUBLIC_TOKEN_QUERY_KEY, false);

  if (siteData) {
    set(SITE_DATA_QUERY_KEY, publishedSiteData(siteData));
    // A section without any isn't always in the file
    set(linksQueryKey(), publishedLinks(siteData) ?? []);
    set(socialsQueryKey(), publishedSocials(siteData) ?? []);
    set(biographyQueryKey(), publishedBiography(siteData));
    const channels = publishedChannels(siteData);
    set(CHANNELS_QUERY_KEY, channels);
    for (const channel of channels) {
      const { uniqueId, content } = channel.fileMetadata.appData;
      for (const key of [uniqueId, content.slug]) set(channelQueryKey(host, key), channel);
    }
  }

  const [, , channelKey, postKey] = path.split('/').map(decodeURIComponent);
  const definition = data.channel && contentOf<ChannelDefinition>(data.channel);
  const channel = definition && toChannelVm(data.channel!.header, definition);
  if (channel && channelKey)
    for (const key of [channelKey, channel.fileMetadata.appData.uniqueId])
      set(channelQueryKey(host, key), channel);

  // For the pictures and videos in a post, which would ask for it
  const setHeader = (header: HomebaseFile<string>) =>
    set(fileHeaderQueryKey(header.fileId), header);

  const setPosts = async (queryKey: unknown[], results: QueryBatchResponseResult[]) => {
    results.forEach(({ searchResults }) => searchResults.forEach(setHeader));
    const page = await firstPageOf(dotYouClient, { results });
    // An empty page with more to come would be drawn as a channel without posts
    const isToAsk = !page.results.length && !!page.cursorState;
    if (!isToAsk) set(queryKey, { pages: [page], pageParams: [undefined] });
    return isToAsk;
  };
  if (data.posts) await setPosts(postsQueryKey(), data.posts.results);
  for (const answer of data.channelPosts?.results ?? [])
    if (await setPosts(postsQueryKey(answer.name), [answer]))
      set(hasPostsQueryKey(answer.name), true);

  if (data.latestArticles)
    await setPosts(postsQueryKey(data.latestArticles.name, 'Article'), [data.latestArticles]);

  const post = data.post && contentOf<PostContent>(data.post);
  if (data.post) setHeader(data.post.header);
  if (channel && post && postKey)
    set(
      postQueryKey(host, channel.fileMetadata.appData.uniqueId, postKey),
      toPostFile(data.post!.header, post)
    );

  if (data.connections) setFirstConnections(queryClient, data.connections);
  if (data.following) {
    const { results, cursor } = data.following;
    const page = { results: results.map(({ odinId }) => odinId), cursorState: cursor };
    set(FOLLOWING_QUERY_KEY, { pages: [page], pageParams: [undefined] });
  }
};
