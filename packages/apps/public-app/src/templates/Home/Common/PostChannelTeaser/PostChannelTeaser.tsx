import { PostContent } from '@homebase-id/js-lib/public';
import { FC, ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  ChannelDefinitionVm,
  HOME_ROOT_PATH,
  listedCaption,
  PrimaryMedia,
  usePostsInfinite,
} from '@homebase-id/common-app';
import { Arrow } from '@homebase-id/common-app/icons';

import { t } from '@homebase-id/common-app';
import { ActionLink } from '@homebase-id/common-app';

import { loadNearEnd } from '../../../../hooks/moved/loadNearEnd';
import './PostChannelTeaser.css';
import { HomebaseFile, PayloadDescriptor } from '@homebase-id/js-lib/core';

interface PostChannelTeaserProps {
  className?: string;
  title: string;
  channel: HomebaseFile<ChannelDefinitionVm>;
  fallback: ReactNode;
}

export const PostChannelTeaser: FC<PostChannelTeaserProps> = ({
  className,
  title,
  channel,
  fallback,
}) => {
  const [index, setIndex] = useState(0);
  const [disableAutomaticIndexCalculcation, setDisableAutomaticIndexCalculation] = useState(false);
  const [maxIndex, setMaxIndex] = useState(1);
  const [clientWidth, setClientWidth] = useState<number>();
  const scrollContainer = useRef<HTMLDivElement>(null);

  const {
    data: blogPosts,
    isFetched: blogsFetched,
    hasNextPage,
    fetchNextPage,
  } = usePostsInfinite({
    channelId: channel?.fileMetadata.appData.uniqueId,
  });
  const flattenedPosts = blogPosts ? blogPosts?.pages?.flatMap((page) => page.results) : [];

  const loadMore = hasNextPage ? () => fetchNextPage({ cancelRefetch: false }) : undefined;

  const doScroll = async (direction: number) => {
    if (direction > 0 && scrollContainer.current)
      await loadNearEnd(scrollContainer.current, loadMore);
    if (scrollContainer?.current) {
      const newIndex = index + direction;
      setIndex(newIndex);
      setDisableAutomaticIndexCalculation(true);

      scrollContainer.current.scrollTo({
        left: newIndex * scrollContainer.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  const calculateIndex = () => {
    if (scrollContainer?.current && !disableAutomaticIndexCalculcation) {
      const calculcatedIndex =
        scrollContainer.current.scrollLeft / scrollContainer.current.clientWidth;
      setIndex(calculcatedIndex);
    }
  };

  // Also when there are more posts, or the row has another width; where it is only once a scroll has ended
  useEffect(() => {
    const row = scrollContainer.current;
    if (!row) return;
    const observer = new ResizeObserver(() => {
      calculateIndex();
      setMaxIndex(row.scrollWidth / row.clientWidth - 1);
    });
    observer.observe(row);
    const scrolled = setTimeout(() => setDisableAutomaticIndexCalculation(false), 1000);
    return () => {
      observer.disconnect();
      clearTimeout(scrolled);
    };
  }, [disableAutomaticIndexCalculcation, flattenedPosts.length]);

  useEffect(() => {
    const handleResize = () => setClientWidth(document.documentElement.clientWidth);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  });

  if (!flattenedPosts?.length && blogsFetched) {
    return <>{fallback}</> || null;
  }

  const dirtyScreenW = 'mx-[calc((100vw-100%)/-2)] w-[100vw] px-[calc((100vw-100%)/2)]';
  return (
    <section
      className={`body-font mb-10 overflow-hidden rounded-lg border-outline-variant bg-background py-6 sm:mx-0 sm:w-auto sm:max-w-none sm:px-5 lg:border ${dirtyScreenW} ${className ?? ''}`}
      style={{
        width: `${clientWidth}px`,
        marginLeft: `calc((${clientWidth}px - 100%) / -2)`,
        marginRight: `calc((${clientWidth}px - 100%) / -2)`,
        paddingLeft: `calc((${clientWidth}px - 100%) / 2)`,
        paddingRight: `calc((${clientWidth}px - 100%) / 2)`,
      }}
    >
      <div className="mb-5 flex flex-row flex-wrap items-center">
        <h2 className="text-2xl">{title}</h2>
        <ActionLink
          href={`${HOME_ROOT_PATH}posts/${
            channel.fileMetadata.appData.content.slug
              ? channel.fileMetadata.appData.content.slug + '/'
              : ''
          }`}
          className="ml-auto"
          icon={Arrow}
          type="mute"
        >
          {t('See all')}
        </ActionLink>
      </div>
      <div className="relative w-full">
        <div
          className="overflow-vertical-hidden overflow-horizontal-scroll flex w-full flex-nowrap"
          ref={scrollContainer}
          onScroll={(e) => {
            calculateIndex();
            loadNearEnd(e.currentTarget, loadMore);
          }}
        >
          {flattenedPosts?.map((postFile) => {
            return (
              <PostTeaser
                className="w-1/2 sm:w-1/3 md:w-1/4 xl:w-1/6"
                postFile={postFile}
                linkRoot={`${HOME_ROOT_PATH}posts/${
                  channel.fileMetadata.appData.content.slug
                    ? channel.fileMetadata.appData.content.slug + '/'
                    : ''
                }`}
                key={postFile?.fileId}
              />
            );
          })}
        </div>
        {index !== 0 ? (
          <div className="absolute bottom-20 left-[-1.6rem] top-0 hidden w-14 flex-col justify-center bg-opacity-25 px-2 sm:flex">
            <button
              aria-label={`${t('Previous')}: ${title}`}
              className="rounded-full bg-surface-container-high p-2"
              onClick={() => doScroll(-1)}
            >
              <Arrow className="rotate-180" />
            </button>
          </div>
        ) : null}
        {index < maxIndex - 0.01 || hasNextPage ? (
          <div className="absolute bottom-20 right-[-1.6rem] top-0 hidden w-14 flex-col justify-center bg-opacity-25 px-2 sm:flex">
            <button
              aria-label={`${t('Next')}: ${title}`}
              className="rounded-full bg-surface-container-high p-2"
              onClick={() => doScroll(+1)}
            >
              <Arrow />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
};

interface PostTeaserProps {
  className: string;
  postFile: HomebaseFile<PostContent>;
  linkRoot: string;
}

const PostTeaser: FC<PostTeaserProps> = ({ className, postFile, linkRoot }) => {
  const postContent = postFile.fileMetadata.appData.content;

  const primaryPayload = postFile.fileMetadata.payloads?.find(
    (pyld) => pyld.key === postContent.primaryMediaFile?.fileKey
  ) as PayloadDescriptor;

  return (
    <div className={`mb-0 h-full flex-shrink-0 flex-grow-0 p-1 ${className}`}>
      <Link
        to={linkRoot + (postContent.slug ?? postContent.id)}
        aria-label={listedCaption(postContent)?.trim() ? undefined : t('Untitled')}
        className="flex flex-col"
      >
        <div className="relative aspect-video overflow-hidden transition-transform duration-300 hover:scale-110">
          {postContent.primaryMediaFile && primaryPayload ? (
            <PrimaryMedia
              file={primaryPayload}
              fileId={postFile.fileId}
              channelId={postContent.channelId}
              previewThumbnail={postFile.fileMetadata.appData.previewThumbnail}
              lastModified={primaryPayload.lastModified || postFile.fileMetadata.updated}
              probablyEncrypted={postFile.fileMetadata.isEncrypted}
            />
          ) : (
            <div className="flex h-full w-full overflow-hidden bg-surface-container-high text-outline-variant">
              <p className="absolute inset-0 p-2 text-6xl leading-none">
                {listedCaption(postContent)}
              </p>
            </div>
          )}
        </div>
        <h2 className="title-font fade-overflow max-h-16 whitespace-normal break-words pt-2 text-lg text-opacity-90">
          {listedCaption(postContent)}
        </h2>
      </Link>
    </div>
  );
};
