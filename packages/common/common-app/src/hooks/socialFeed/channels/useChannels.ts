import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BlogConfig,
  ChannelDefinition,
  ChannelTemplate,
  getChannelDefinitions,
  GetFile,
  ResponseEntry,
} from '@homebase-id/js-lib/public';

import { DotYouClient, HomebaseFile, NewHomebaseFile } from '@homebase-id/js-lib/core';
import { useDotYouClientContext } from '../../auth/useDotYouClientContext';
export interface ChannelDefinitionVm extends ChannelDefinition {
  template: ChannelTemplate;
}

export const parseChannelTemplate = (templateId: number | undefined) => {
  return parseInt(templateId + '') === ChannelTemplate.LargeCards
    ? ChannelTemplate.LargeCards
    : parseInt(templateId + '') === ChannelTemplate.MasonryLayout
      ? ChannelTemplate.MasonryLayout
      : ChannelTemplate.ClassicBlog;
};

export const toChannelVm = <T>(
  file: HomebaseFile<T> | NewHomebaseFile<T>,
  content = file.fileMetadata.appData.content as ChannelDefinition | undefined
) =>
  ({
    ...file,
    fileMetadata: {
      ...file.fileMetadata,
      appData: {
        ...file.fileMetadata.appData,
        content: { ...content, template: parseChannelTemplate(content?.templateId) },
      },
    },
  }) as HomebaseFile<ChannelDefinitionVm>;

export const CHANNELS_QUERY_KEY = ['channels'];

export const fetchCachedPublicChannels = async (dotYouClient: DotYouClient) => {
  const channels = publishedChannels(await GetFile(dotYouClient, 'sitedata.json'));
  return channels.length ? channels : null;
};

export const publishedChannels = (siteData: Map<string, ResponseEntry[]>) =>
  [...siteData.values()]
    .flat()
    .filter(
      ({ header }) => header.fileMetadata.appData.fileType === BlogConfig.ChannelDefinitionFileType
    )
    .map(({ header, payload }) => toChannelVm(header, payload as ChannelDefinition | undefined));

export const useChannels = ({
  isAuthenticated,
  isOwner,
}: {
  isAuthenticated: boolean;
  isOwner: boolean;
}) => {
  const dotYouClient = useDotYouClientContext();
  const queryClient = useQueryClient();

  const fetchChannelData = async () => {
    const fetchDynamicData = async () => {
      try {
        return (await getChannelDefinitions(dotYouClient))?.map((channel) => toChannelVm(channel));
      } catch (e) {
        console.error('[useChannels] failed to fetch dynamic data', e);
      }
    };

    const returnData = isOwner
      ? await fetchDynamicData()
      : ((await fetchCachedPublicChannels(dotYouClient)) ?? (await fetchDynamicData()));

    if (isAuthenticated && !isOwner) {
      // We are authenticated, so we might have more data when fetching non-static data; Let's do so async with timeout to allow other static info to load and render
      setTimeout(async () => {
        const dynamicData = await fetchDynamicData();
        if (dynamicData) queryClient.setQueryData(CHANNELS_QUERY_KEY, dynamicData);
      }, 500);
    }

    return returnData;
  };

  return useQuery({
    queryKey: CHANNELS_QUERY_KEY,
    queryFn: fetchChannelData,
    staleTime: 1000 * 60 * 60, // 1 hour
  });
};

export const invalidateChannels = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: CHANNELS_QUERY_KEY });
};

export const updateCacheChannels = (
  queryClient: QueryClient,
  transformFn: (
    data: HomebaseFile<ChannelDefinitionVm>[]
  ) => HomebaseFile<ChannelDefinitionVm>[] | undefined
) => {
  const queryData =
    queryClient.getQueryData<HomebaseFile<ChannelDefinitionVm>[]>(CHANNELS_QUERY_KEY);
  if (!queryData) return;

  const newQueryData = transformFn(queryData);
  if (!newQueryData) return;

  queryClient.setQueryData(CHANNELS_QUERY_KEY, newQueryData);
  return queryData;
};
