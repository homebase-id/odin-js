import {
  DotYouClient,
  FileQueryParams,
  GetBatchQueryResultOptions,
  QueryBatchCollectionResponse,
} from '@homebase-id/js-lib/core';
import { stringifyArrayToQueryParams } from '@homebase-id/js-lib/helpers';

export const queryBatchCachedCollection = async (
  dotYouClient: DotYouClient,
  queries: {
    name: string;
    queryParams: FileQueryParams;
    resultOptions: GetBatchQueryResultOptions;
  }[]
): Promise<QueryBatchCollectionResponse> => {
  const client = dotYouClient.createAxiosClient();

  const updatedQueries = queries.map((query) => ({
    ...query,
    queryParams: { ...query.queryParams, fileState: query.queryParams.fileState || [1] },
    resultOptionsRequest: query.resultOptions,
  }));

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
