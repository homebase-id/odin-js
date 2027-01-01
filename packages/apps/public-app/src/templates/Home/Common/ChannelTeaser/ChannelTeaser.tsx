import { FC } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { hasPostsQueryKey, HOME_ROOT_PATH, t, usePostsInfinite } from '@homebase-id/common-app';
import { ChannelDefinitionVm } from '@homebase-id/common-app';

import { Arrow } from '@homebase-id/common-app/icons';
import { HomebaseFile } from '@homebase-id/js-lib/core';

interface ChannelTeaserProps {
  className?: string;
  channel: HomebaseFile<ChannelDefinitionVm>;
}

/** A channel is shown once it has posts; a collaborative one always is */
// eslint-disable-next-line react-refresh/only-export-components
export const useIsChannelShown = (channel: HomebaseFile<ChannelDefinitionVm>) => {
  const channelId = channel.fileMetadata.appData.uniqueId as string;
  const hasPosts = useQueryClient().getQueryData<boolean>(hasPostsQueryKey(channelId));
  const { data: blogPosts, isFetched: blogPostsFetched } = usePostsInfinite({
    channelId,
    enabled: !hasPosts,
    // We don't pass the pageSize as it would force another call to the API when fetching the actual first page
  });

  const flattenedPosts = blogPosts ? blogPosts?.pages?.flatMap((page) => page.results) : [];
  return (
    hasPosts ||
    !blogPostsFetched ||
    !!flattenedPosts?.length ||
    !!channel.fileMetadata.appData.content.isCollaborative
  );
};

const ChannelTeaser: FC<ChannelTeaserProps> = ({ className, channel }) => {
  if (!useIsChannelShown(channel)) return null;

  const targetHref = `${HOME_ROOT_PATH}posts/${channel.fileMetadata.appData.content.slug ?? '#'}`;

  return (
    <div className={className}>
      <Link to={targetHref}>
        <div className="relative h-full overflow-hidden rounded-lg border-outline-variant bg-background px-4 py-4 hover:shadow-md lg:border lg:px-8 lg:py-16">
          <h1 className="title-font mb-3 text-xl font-medium sm:text-2xl">
            {channel.fileMetadata.appData.content.name}
          </h1>
          {channel.fileMetadata.appData.content.description && (
            <p className="mb-3 leading-relaxed">
              {channel.fileMetadata.appData.content.description}
            </p>
          )}
          <p className="inline-flex items-center text-primary">
            {t('See all')}
            <Arrow className="ml-2 h-5 w-5" />
          </p>
        </div>
      </Link>
    </div>
  );
};
export default ChannelTeaser;
