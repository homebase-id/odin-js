import { Virtualizer, useWindowVirtualizer } from '@tanstack/react-virtual';
import { PostContent } from '@homebase-id/js-lib/public';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BLOG_POST_INFIITE_PAGE_SIZE,
  HOME_ROOT_PATH,
  Label,
  SubtleMessage,
  usePostsInfinite,
  useDotYouClientContext,
} from '@homebase-id/common-app';
import { Select } from '@homebase-id/common-app';
import { flattenInfinteData } from '@homebase-id/common-app';
import { t } from '@homebase-id/common-app';
import { useChannels } from '@homebase-id/common-app';
import ChannelTeaser from '../ChannelTeaser/ChannelTeaser';
import { LoadingBlock } from '@homebase-id/common-app';
import { PostTeaser } from '@homebase-id/common-app';
import LoginDialog from '../../../../components/Dialog/LoginDialog/LoginDialog';
import { HomebaseFile } from '@homebase-id/js-lib/core';
import { stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { useNavigate } from 'react-router-dom';
import { isReachingPlace, useReachPlace } from '../../../../hooks/moved/placeToReach';
import { useHasMoved } from '../../../../hooks/moved/useHasMoved';

const VerticalPosts = ({ className }: { className?: string }) => {
  return (
    <div className={className ?? ''}>
      <div className="grid max-w-7xl grid-cols-1 gap-4 lg:grid-cols-5 xl:grid-cols-6">
        <ChannelSidebar className="lg:order-2 lg:col-span-2" />
        <MainVerticalPosts className="lg:col-span-3" />
      </div>
    </div>
  );
};

const ChannelSidebar = ({ className }: { className: string }) => {
  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const isAuthenticated = dotYouClient.isAuthenticated();

  const navigate = useNavigate();
  const { data: channels } = useChannels({ isAuthenticated, isOwner });
  if (!channels?.length || channels.length === 1) return null;

  return (
    <div className={className}>
      <div className="hidden grid-flow-row gap-4 lg:grid">
        {channels?.map((channel) => {
          return (
            <ChannelTeaser
              key={channel.fileMetadata.appData.uniqueId}
              channel={channel}
              className={'w-full'}
            />
          );
        })}
      </div>
      <div className="lg:hidden">
        <Label>{t('Channel')}:</Label>
        <Select
          defaultValue={'all'}
          onChange={(e) => {
            const channel = channels?.find((chnl) =>
              stringGuidsEqual(chnl.fileMetadata.appData.uniqueId, e.target.value)
            );
            if (!channel) return;
            const targetHref = `${HOME_ROOT_PATH}posts/${channel.fileMetadata.appData.content.slug ?? '#'}`;

            navigate(targetHref);
          }}
          className="border border-outline-variant py-4"
        >
          <option value="all">{t('All channels')}</option>
          {channels?.map((channel) => (
            <option
              value={channel.fileMetadata.appData.uniqueId}
              key={channel.fileMetadata.appData.uniqueId}
            >
              {channel.fileMetadata.appData.content.name}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
};

// Docs for combination of Virtual and infinite:
// https://tanstack.com/virtual/v3/docs/examples/react/infinite-scroll
export const MainVerticalPosts = ({
  className,
  channelId,
  shows,
  limit,
  isFarDown,
}: {
  className: string;
  channelId?: string;
  shows?: (post: HomebaseFile<PostContent>) => boolean;
  limit?: number;
  isFarDown?: boolean;
}) => {
  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const isAuthenticated = dotYouClient.isAuthenticated();
  const { data: channels } = useChannels({ isAuthenticated, isOwner });
  const showAuthor =
    !!channels?.find(
      (channel) =>
        channel.fileMetadata.appData.content.isCollaborative &&
        channel.fileMetadata.appData.content.showOnHomePage
    ) || false;

  const [isLogin, setIsLogin] = useState(false);
  const hasMoved = useHasMoved();

  const {
    data: blogPosts,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isFetchingNextPage,
    isFetched: isPostsLoaded,
  } = usePostsInfinite({ channelId: channelId });
  const allPosts = flattenInfinteData<HomebaseFile<PostContent>>(
    blogPosts,
    BLOG_POST_INFIITE_PAGE_SIZE
  );
  const shownPosts = shows ? allPosts.filter(shows) : allPosts;
  const flattenedPosts = shownPosts.slice(0, limit);
  // The limit left posts out, so neither more nor the end of them is to be told
  const isCut =
    !!limit && (shownPosts.length > limit || (shownPosts.length === limit && hasNextPage));
  const hasMorePosts = hasNextPage && !isCut;
  const isLookingOn = isFetchingNextPage || (hasMoved && hasMorePosts);

  useReachPlace({
    data: blogPosts,
    hasMore: hasMorePosts,
    isFetching,
    loadMore: () => fetchNextPage({ cancelRefetch: false }),
  });

  const parentRef = useRef<HTMLDivElement>(null);
  const parentOffsetRef = useRef(0);

  useLayoutEffect(() => {
    parentOffsetRef.current = parentRef.current?.offsetTop ?? 0;
  }, []);

  const [documentOffset, setDocumentOffset] = useState<number>();
  const hasList = isPostsLoaded && !!flattenedPosts.length;

  // Measured again whenever the document's height changes: what is above the list may have
  useLayoutEffect(() => {
    const list = parentRef.current;
    if (!list || !isFarDown) return;
    const measure = () =>
      setDocumentOffset(Math.round(list.getBoundingClientRect().top + window.scrollY));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [hasList, isFarDown]);

  const virtualizer = useWindowVirtualizer({
    count: flattenedPosts?.length + (isCut ? 0 : 1), // Add 1 so we have an index for the 'loaderRow'
    estimateSize: () => 300, // Rough size of a postTeasercard
    scrollMargin: documentOffset ?? parentOffsetRef.current,
    overscan: 5, // Amount of items to load before and after (improved performance especially with images)
    initialOffset: window.scrollY, // Take scroll position from window so we can restore tab positioning
    scrollToFn: (
      offset: number,
      { adjustments = 0, behavior }: { adjustments?: number; behavior?: ScrollBehavior },
      instance: Virtualizer<Window, Element>
    ) => {
      if (isReachingPlace()) return;
      // We block big adjustments to prevent the user from loosing their scroll position when expanding a post
      if (Math.abs(adjustments) >= window.screenY) return;
      const toOffset = offset + adjustments;

      instance.scrollElement?.scrollTo?.({
        [instance.options.horizontal ? 'left' : 'top']: toOffset,
        behavior,
      });
    },
  });

  useEffect(() => {
    const [lastItem] = [...virtualizer.getVirtualItems()].reverse();
    if (!lastItem) return;

    if (hasMoved && lastItem.index >= flattenedPosts?.length - 1 && hasMorePosts && !isFetching) {
      fetchNextPage({ cancelRefetch: false });
    }
  }, [
    hasMoved,
    hasMorePosts,
    fetchNextPage,
    flattenedPosts?.length,
    isFetching,
    virtualizer.getVirtualItems(),
  ]);

  const items = virtualizer.getVirtualItems();

  return (
    <>
      <div className={className}>
        {!isPostsLoaded || (!flattenedPosts.length && isLookingOn) ? (
          <div className="flex flex-col gap-4 px-4">
            <LoadingBlock className="h-10" />
            <LoadingBlock className="h-10" />
            <LoadingBlock className="h-10" />
          </div>
        ) : flattenedPosts?.length ? (
          <div ref={parentRef}>
            <div
              className="relative w-full"
              style={{
                height: virtualizer.getTotalSize(),
              }}
            >
              <div
                className="absolute left-0 top-0 w-full"
                style={{
                  transform: `translateY(${items[0]?.start - virtualizer.options.scrollMargin}px)`,
                }}
              >
                {items.map((virtualRow) => {
                  const isLoaderRow = virtualRow.index > flattenedPosts.length - 1;
                  if (isLoaderRow) {
                    return (
                      <div
                        key={virtualRow.key}
                        data-index={virtualRow.index}
                        ref={virtualizer.measureElement}
                        className="pt-5"
                      >
                        {hasMorePosts || isFetchingNextPage ? (
                          <div className="animate-pulse" key={'loading'}>
                            {t('Loading...')}
                          </div>
                        ) : (
                          <div className="italic opacity-50" key={'no-more'}>
                            {t('No more posts')}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const postFile = flattenedPosts[virtualRow.index];
                  return (
                    <div
                      key={virtualRow.key}
                      data-index={virtualRow.index}
                      ref={virtualizer.measureElement}
                      className="py-2 first:pt-0 last:pb-0"
                    >
                      <PostTeaser
                        key={postFile.fileId}
                        postFile={postFile}
                        hideImageWhenNone={true}
                        showChannel={true}
                        allowExpand={true}
                        login={() => setIsLogin(true)}
                        showAuthor={showAuthor}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : hasMorePosts ? null : (
          <SubtleMessage>{t('Nothing has been posted yet')}</SubtleMessage>
        )}
      </div>
      <LoginDialog
        isOpen={isLogin}
        onCancel={() => setIsLogin(false)}
        title={t('Login required')}
        returnPath={window.location.pathname}
      />
    </>
  );
};

export default VerticalPosts;
