import {
  DotYouClient,
  FileQueryParams,
  GetBatchQueryResultOptions,
  SystemFileType,
  QueryBatchCollectionResponse,
  DEFAULT_QUERY_BATCH_RESULT_OPTION,
} from '@homebase-id/js-lib/core';
import { stringifyArrayToQueryParams } from '@homebase-id/js-lib/helpers';
import { BlogConfig, ChannelDefinition, GetFile, ResponseEntry } from '@homebase-id/js-lib/public';
import { toChannelVm } from '../channels/useChannels';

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

export const queryBatchCachedCollection = async (
  dotYouClient: DotYouClient,
  queries: {
    name: string;
    queryParams: FileQueryParams;
    resultOptions?: GetBatchQueryResultOptions;
  }[],
  systemFileType?: SystemFileType
): Promise<QueryBatchCollectionResponse> => {
  const client = dotYouClient.createAxiosClient({
    systemFileType,
  });

  const updatedQueries = queries.map((query) => {
    const ro = query.resultOptions ?? DEFAULT_QUERY_BATCH_RESULT_OPTION;
    return {
      ...query,
      queryParams: { ...query.queryParams, fileState: query.queryParams.fileState || [1] },
      resultOptionsRequest: ro,
    };
  });

  const requestPromise = (() => {
    const queryParams = stringifyArrayToQueryParams([
      ...updatedQueries.map((q) => ({ name: q.name, ...q.queryParams, ...q.resultOptionsRequest })),
    ]);

    const getUrl = '/home/data/cacheable/qbc?' + queryParams;
    // Max Url is 1800 so we keep room for encryption overhead
    if ([...(client.defaults.baseURL || ''), ...getUrl].length > 1800) {
      return client.post<QueryBatchCollectionResponse>('/home/data/cacheable/qbc', {
        queries: updatedQueries,
      });
    } else {
      return client.get<QueryBatchCollectionResponse>(getUrl);
    }
  })();

  return requestPromise.then((response) => response.data);
};
