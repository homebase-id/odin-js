import { ActionLink, ellipsisAtMaxChar, useDotYouClientContext } from '@homebase-id/common-app';
import { t } from '@homebase-id/common-app';

import { Feed, Check } from '@homebase-id/common-app/icons';
import { useFollowDetail } from '../../../hooks/follow/useFollowDetail';
import { ApiType, DotYouClient, HomebaseFile } from '@homebase-id/js-lib/core';
import { stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { ChannelDefinition } from '@homebase-id/js-lib/public';

// eslint-disable-next-line react-refresh/only-export-components
export const useFollowLink = (channel?: HomebaseFile<ChannelDefinition>) => {
  const dotYouClient = useDotYouClientContext();
  const loggedInIdentity = dotYouClient.getLoggedInIdentity();
  const isOwner = dotYouClient.isOwner();
  const { data } = useFollowDetail().fetch;

  const isFollowing =
    (!channel && data?.notificationType === 'allNotifications') ||
    (channel &&
      data?.channels?.some((chnl) =>
        stringGuidsEqual(chnl.alias, channel.fileMetadata.appData.uniqueId)
      )) ||
    false;

  return {
    isOwner,
    isFollowing,
    href:
      (dotYouClient.isAuthenticated() && loggedInIdentity
        ? `${new DotYouClient({ hostIdentity: loggedInIdentity, api: ApiType.Guest }).getRoot()}/owner/follow/following/${window.location.hostname}?return=${encodeURIComponent(window.location.href)}`
        : `${import.meta.env.VITE_CENTRAL_LOGIN_HOST}/redirect/owner/follow/following/${window.location.hostname}?return=${encodeURIComponent(window.location.href)}`) +
      (channel ? `?chnl=${channel.fileMetadata.appData.uniqueId}` : ''),
  };
};

const FollowLink = ({
  className,
  channel,
}: {
  className?: string;
  channel?: HomebaseFile<ChannelDefinition>;
}) => {
  const { isOwner, isFollowing, href } = useFollowLink(channel);
  if (isOwner) return null;

  return (
    <>
      <ActionLink
        className={`w-auto ${className ?? ''}`}
        href={href}
        icon={isFollowing ? Check : Feed}
        type={isFollowing ? 'secondary' : 'primary'}
      >
        <span className="flex flex-col leading-tight">
          {isFollowing ? t('Following') : t('Follow')}
          {channel ? (
            <small className="block">
              {ellipsisAtMaxChar(channel.fileMetadata.appData.content.name, 20)}
            </small>
          ) : null}
        </span>
      </ActionLink>
    </>
  );
};

export default FollowLink;
