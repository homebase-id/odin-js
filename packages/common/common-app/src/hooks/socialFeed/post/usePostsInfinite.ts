import { QueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { formatGuidId } from '@homebase-id/js-lib/helpers';
import { PostType } from '@homebase-id/js-lib/public';
import { useChannels } from '../channels/useChannels';
import { useDotYouClientContext } from '../../auth/useDotYouClientContext';
import { fetchPostsPage, POSTS_PAGE_SIZE, PostsRest } from './postsPage';

type usePostsInfiniteProps = {
  channelId?: string;
  postType?: PostType;
  enabled?: boolean;
  includeHidden?: boolean;
};

export const BLOG_POST_INFIITE_PAGE_SIZE = POSTS_PAGE_SIZE;

export const postsQueryKey = (channelId?: string, postType?: PostType, includeHidden = false) => [
  'posts',
  channelId ? formatGuidId(channelId) : '',
  postType || '',
  includeHidden,
];

/** That a channel has posts, when the page came with that and none of them */
export const hasPostsQueryKey = (channelId: string) => ['has-posts', formatGuidId(channelId)];

export const usePostsInfinite = ({
  channelId,
  postType,
  enabled = true,
  includeHidden = false,
}: usePostsInfiniteProps) => {
  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const isAuthenticated = dotYouClient.isAuthenticated();
  const { data: channels } = useChannels({ isAuthenticated, isOwner });

  return useInfiniteQuery({
    queryKey: postsQueryKey(channelId, postType, includeHidden),
    initialPageParam: undefined as PostsRest | undefined,
    queryFn: ({ pageParam: rest }) =>
      fetchPostsPage({
        dotYouClient,
        isAuthenticated,
        rest,
        channelId,
        postType,
        channels,
        includeHidden,
      }),
    getNextPageParam: (lastPage) => lastPage?.cursorState,
    staleTime: 1000 * 60 * 60, // 1 hour
    enabled: enabled,
  });
};

export const invalidatePosts = (queryClient: QueryClient, channelId: string) => {
  queryClient.invalidateQueries({
    queryKey: postsQueryKey(channelId).slice(0, 2),
    exact: false,
  });
};
