import { flattenInfinteData, usePostsInfinite } from '@homebase-id/common-app';
import type { HomebaseFile } from '@homebase-id/js-lib/core';
import type { PostContent } from '@homebase-id/js-lib/public';
import { useLoadOn } from './useLoadOn';

const LOOKED_THROUGH = 30;

/** Those of the newest 30 posts that are shown; the page before may have loaded fewer than this one draws first */
export const useFirstPosts = ({
  channelId,
  enabled,
  shows,
  count,
}: {
  channelId?: string;
  enabled?: boolean;
  shows: (post: HomebaseFile<PostContent>) => boolean;
  /** How many are drawn first */
  count: number;
}) => {
  const { data, isFetched, isFetching, hasNextPage, fetchNextPage } = usePostsInfinite({
    channelId,
    enabled,
  });
  const loaded = flattenInfinteData<HomebaseFile<PostContent>>(data).slice(0, LOOKED_THROUGH);
  const posts = loaded.filter(shows);
  const isShort =
    enabled !== false && !!hasNextPage && posts.length < count && loaded.length < LOOKED_THROUGH;
  useLoadOn(isShort, data, isFetching, () => fetchNextPage({ cancelRefetch: false }));
  return { posts, isAll: isFetched && !hasNextPage };
};
