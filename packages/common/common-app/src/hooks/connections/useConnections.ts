import { useInfiniteQuery, QueryClient } from '@tanstack/react-query';
import { NumberCursoredResult } from '@homebase-id/js-lib/core';
import { getConnections, ActiveConnection } from '@homebase-id/js-lib/network';
import { useDotYouClientContext } from '../auth/useDotYouClientContext';

const activeConnectionsQueryKey = (pageSize: number) => ['active-connections', pageSize];

/** As many as the public website shows at a time */
export const CONNECTIONS_PAGE_SIZE = 30;

interface useActiveConnectionsProps {
  pageSize: number;
}

export const useActiveConnections = (
  { pageSize }: useActiveConnectionsProps = {
    pageSize: 10,
  }
) => {
  const dotYouClient = useDotYouClientContext();

  const fetchConnections = async (
    { pageSize, cursor }: { pageSize: number; cursor?: unknown } = {
      pageSize: 10,
    }
  ) => {
    try {
      return await getConnections(dotYouClient, {
        cursor: cursor ?? undefined,
        count: pageSize,
      });
    } catch (ex) {
      console.warn('[useActiveConnections] Failed to fetch connections', ex);
      return {
        cursor: 0,
        results: [],
      } as NumberCursoredResult<ActiveConnection>;
    }
  };

  return {
    fetch: useInfiniteQuery({
      queryKey: activeConnectionsQueryKey(pageSize),
      initialPageParam: undefined as unknown | undefined,
      queryFn: ({ pageParam }) => fetchConnections({ pageSize: pageSize, cursor: pageParam }),
      getNextPageParam: (lastPage) =>
        lastPage.results?.length >= pageSize && lastPage.cursor !== 0 ? lastPage.cursor : undefined,
      refetchOnWindowFocus: false,
    }),
  };
};

/** The first page as it came with the public website's page; the hook asks each time it is used, but not right after this */
export const setFirstConnections = (
  queryClient: QueryClient,
  firstPage: NumberCursoredResult<ActiveConnection>
) => {
  const queryKey = activeConnectionsQueryKey(CONNECTIONS_PAGE_SIZE);
  queryClient.setQueryData(queryKey, { pages: [firstPage], pageParams: [undefined] });
  queryClient.setQueryDefaults(queryKey, {
    staleTime: ({ state }) => (state.dataUpdateCount === 1 ? 1000 * 60 * 60 : 0),
  });
};

export const invalidateActiveConnections = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: ['active-connections'], exact: false });
};
