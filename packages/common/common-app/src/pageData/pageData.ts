import { QueryClient } from '@tanstack/react-query';
import {
  CursoredResult,
  DotYouClient,
  HomebaseFile,
  NumberCursoredResult,
  QueryBatchCollectionResponse,
  QueryBatchResponse,
} from '@homebase-id/js-lib/core';
import { formatGuidId, stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { ActiveConnection } from '@homebase-id/js-lib/network';
import { ChannelDefinition, PostContent, SetFile } from '@homebase-id/js-lib/public';
import { isSignedOut } from '../hooks/auth/isSignedOut';
import { publishedBiography } from '../hooks/attributes/biography/useBiography';
import { publishedLinks } from '../hooks/attributes/links/useLinks';
import { publishedSocials } from '../hooks/attributes/links/useSocials';
import { publishedSiteData } from '../hooks/siteData/useSiteData';
import { ChannelDefinitionVm, toChannelVm } from '../hooks/socialFeed/channels/useChannels';
import { publishedChannels } from '../hooks/socialFeed/post/cachedDataHelpers';
import { firstPageOf } from '../hooks/socialFeed/post/postsPage';
import { postsQueryKey } from '../hooks/socialFeed/post/usePostsInfinite';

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
  latestArticles?: QueryBatchResponse;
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

/** With its full text, or undefined when a payload with some of it isn't there */
const withText = <T extends object>({
  header,
  payloads,
}: PublicFile): HomebaseFile<T> | undefined => {
  const { appData, payloads: listed } = header.fileMetadata;
  const keys = ['dflt_key', 'pst_text'].filter((key) => listed?.some((p) => p.key === key));
  if (keys.some((key) => !payloads[key])) return;
  const content: T = Object.assign(
    JSON.parse(appData.content || '{}'),
    ...keys.map((key) => payloads[key])
  );
  return {
    ...header,
    fileMetadata: { ...header.fileMetadata, appData: { ...appData, content } },
  };
};

/**
 * Puts the page's data where the hooks look first, so that drawing the page asks for nothing. Someone who is signed in
 * can see more than is in it, so for them only the published file is used, and the rest is asked for.
 * @param path The address the page was sent for
 */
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
  const setPages = <T>(queryKey: unknown[], page: T) =>
    set(queryKey, { pages: [page], pageParams: [undefined] });

  if (data.isSignedOut) set(['verify-public-token'], false);

  const channels = siteData ? publishedChannels(siteData) : [];
  if (siteData) {
    set(['site-data'], publishedSiteData(siteData));
    // A section without any isn't always in the file
    set(['links', ''], publishedLinks(siteData) ?? []);
    set(['socials', ''], publishedSocials(siteData) ?? []);
    set(['biography', ''], publishedBiography(siteData));
    set(['channels'], channels);
  }

  const idOf = (channel: HomebaseFile<ChannelDefinitionVm>) =>
    channel.fileMetadata.appData.uniqueId as string;
  for (const channel of channels) {
    const { slug } = channel.fileMetadata.appData.content;
    for (const key of [idOf(channel), idOf(channel).replace(/-/g, ''), slug])
      set(['channel', host, key], channel);
  }

  const [, , channelKey, postKey] = path.split('/').map(decodeURIComponent);
  const definition = data.channel && withText<ChannelDefinition>(data.channel);
  const channel = definition && toChannelVm(definition);
  if (channel && channelKey) set(['channel', host, channelKey], channel);

  // As the channel lists have them
  const channelIdOf = (name: string) =>
    [...(channel ? [channel] : []), ...channels]
      .map(idOf)
      .find((id) => stringGuidsEqual(id, name)) ?? formatGuidId(name);

  if (data.posts) setPages(postsQueryKey(), await firstPageOf(dotYouClient, data.posts));
  for (const answer of data.channelPosts?.results ?? [])
    setPages(
      postsQueryKey(channelIdOf(answer.name)),
      await firstPageOf(dotYouClient, { results: [answer] })
    );

  if (channel && data.latestArticles) {
    const answer = { ...data.latestArticles, name: idOf(channel) };
    setPages(
      postsQueryKey(idOf(channel), 'Article'),
      await firstPageOf(dotYouClient, { results: [answer] })
    );
  }

  const post = data.post && withText<PostContent>(data.post);
  if (channel && post && postKey) {
    const { originalAuthor, senderOdinId, appData } = post.fileMetadata;
    set(['post', host, idOf(channel), postKey], {
      ...post,
      fileMetadata: {
        ...post.fileMetadata,
        originalAuthor: originalAuthor || appData.content.authorOdinId || senderOdinId,
      },
    });
  }

  if (data.connections) {
    setPages(['active-connections', 30], data.connections);
    // The hook asks each time it is used; not right after the page brought them
    queryClient.setQueryDefaults(['active-connections', 30], {
      staleTime: ({ state }) => (state.dataUpdateCount === 1 ? 1000 * 60 * 60 : 0),
    });
  }
  if (data.following) {
    const { results, cursor } = data.following;
    const following: CursoredResult<string[]> = {
      results: results.map(({ odinId }) => odinId),
      cursorState: cursor,
    };
    setPages(['following'], following);
  }
};
