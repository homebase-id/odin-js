import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BlogConfig,
  ChannelDefinition,
  getChannelDefinition,
  getChannelDefinitionBySlug,
} from '@homebase-id/js-lib/public';

import {
  ChannelDefinitionVm,
  CHANNELS_QUERY_KEY,
  fetchCachedPublicChannels,
  toChannelVm,
} from './useChannels';
import { useDotYouClientContext } from '../../../..';
import { isSignedOut } from '../../auth/isSignedOut';
import { formatGuidId, isAGuidId, stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { HomebaseFile, NewHomebaseFile } from '@homebase-id/js-lib/core';
import { getChannelOverPeer, getChannelBySlugOverPeer } from '@homebase-id/js-lib/peer';

type useChannelsProps = {
  odinId?: string;
  channelKey?: string;
};

/** @param channelKey The channel's slug, or its id in any spelling */
export const channelQueryKey = (odinId: string, channelKey?: string) => [
  'channel',
  odinId,
  channelKey && isAGuidId(channelKey) ? formatGuidId(channelKey) : channelKey,
];

export const useChannel = ({ odinId, channelKey }: useChannelsProps) => {
  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const queryClient = useQueryClient();

  const fetchChannelData = async ({ channelKey }: useChannelsProps) => {
    if (!channelKey) return null;

    if (!odinId || odinId === dotYouClient.getHostIdentity()) {
      const cachedChannels =
        queryClient.getQueryData<HomebaseFile<ChannelDefinitionVm>[]>(CHANNELS_QUERY_KEY);
      if (cachedChannels) {
        const foundChannel = cachedChannels.find(
          (chnl) =>
            stringGuidsEqual(chnl.fileMetadata.appData.uniqueId, channelKey) ||
            chnl.fileMetadata.appData.content.slug === channelKey
        );
        if (foundChannel) return foundChannel;
      }

      const channel = (await fetchCachedPublicChannels(dotYouClient))?.find(
        (chnl) =>
          stringGuidsEqual(chnl.fileMetadata.appData.uniqueId, channelKey) ||
          chnl.fileMetadata.appData.content.slug === channelKey
      );
      if (channel && !isOwner) return channel;

      const directFetchOfChannel =
        (await getChannelDefinitionBySlug(dotYouClient, channelKey)) ||
        (await getChannelDefinition(dotYouClient, channelKey));

      if (directFetchOfChannel) {
        return toChannelVm(directFetchOfChannel);
      }
      return null;
    } else {
      // Optimization to not fetch similar content, might break if the public channel is adapted by the user... Perhaps we should always keep the slug?
      if (channelKey === BlogConfig.PublicChannelId) return BlogConfig.PublicChannelNewDsr;
      if (isSignedOut(dotYouClient)) return null;

      return (
        (await getChannelBySlugOverPeer(dotYouClient, odinId, channelKey)) ||
        (await getChannelOverPeer(dotYouClient, odinId, channelKey)) ||
        null
      );
    }
  };

  return {
    fetch: useQuery({
      queryKey: channelQueryKey(odinId || dotYouClient.getHostIdentity(), channelKey),
      queryFn: () => fetchChannelData({ channelKey }),
      staleTime: 1000 * 60 * 60, // 1 hour
      enabled: !!channelKey,
    }),
  };
};

export const invalidateChannel = (queryClient: QueryClient, odinId: string, channelKey: string) => {
  queryClient.invalidateQueries({ queryKey: channelQueryKey(odinId, channelKey) });
};

export const updateCacheChannel = (
  queryClient: QueryClient,
  odinId: string,
  channelKey: string,
  transformFn: (
    data: HomebaseFile<ChannelDefinition> | NewHomebaseFile<ChannelDefinition> | null
  ) => HomebaseFile<ChannelDefinition> | NewHomebaseFile<ChannelDefinition> | null
) => {
  const queryData = queryClient.getQueryData<
    HomebaseFile<ChannelDefinition> | NewHomebaseFile<ChannelDefinition> | null
  >(channelQueryKey(odinId, channelKey));
  if (!queryData) return;

  const newQueryData = transformFn(queryData);
  if (!newQueryData) return;

  queryClient.setQueryData(channelQueryKey(odinId, channelKey), newQueryData);
};
