import { QueryClient, useQuery } from '@tanstack/react-query';
import {
  getConnectionInfo,
  getPendingRequest,
  getSentRequest,
} from '@homebase-id/js-lib/network';
import { isSignedOut } from '../auth/isSignedOut';
import { useDotYouClientContext } from '../auth/useDotYouClientContext';

const domainRegex = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]{2,25}(?::\d{1,5})?$/i;
export const useConnectionInfo = ({ odinId }: { odinId?: string }) => {
  const dotYouClient = useDotYouClientContext();

  const doGetConnectionInfo = async (odinId: string) => {
    if (!odinId) return null;

    if (!domainRegex.test(odinId)) {
      return null;
    }

    const connectionInfo = await getConnectionInfo(dotYouClient, odinId);
    if (connectionInfo && connectionInfo.status.toLowerCase() !== 'none')
      return connectionInfo || null;

    return null;
  };

  return {
    fetch: useQuery({
      queryKey: ['connection-info', odinId],
      queryFn: () => doGetConnectionInfo(odinId as string),
      enabled: !!odinId && !isSignedOut(dotYouClient),
      staleTime: 1000 * 5, // 5sec
    }),
  };
};

export const useDetailedConnectionInfo = ({ odinId }: { odinId?: string }) => {
  const dotYouClient = useDotYouClientContext();
  const connectionInfoQuery = useConnectionInfo({ odinId }).fetch;

  const doGetDetailedConnectionInfo = async (odinId: string) => {
    if (!odinId) return;

    const pendingRequest = await getPendingRequest(dotYouClient, odinId);
    if (pendingRequest) return pendingRequest;

    const sentRequest = await getSentRequest(dotYouClient, odinId);
    if (sentRequest) return sentRequest;

    return null;
  };

  const detailedConnectionInfoQuery = useQuery({
    queryKey: ['detailed-connection-info', odinId],
    queryFn: () => doGetDetailedConnectionInfo(odinId as string),
    enabled:
      !!odinId &&
      connectionInfoQuery.isFetched &&
      connectionInfoQuery.data?.status.toLowerCase() !== 'connected' &&
      connectionInfoQuery.data?.status.toLowerCase() !== 'blocked',
    staleTime: 1000 * 5, // 5sec
  });

  return {
    fetch:
      connectionInfoQuery.data?.status.toLowerCase() === 'connected' ||
      connectionInfoQuery.data?.status.toLowerCase() === 'blocked' ||
      !connectionInfoQuery.isFetched
        ? connectionInfoQuery
        : detailedConnectionInfoQuery,
  };
};

export const invalidateConnectionInfo = async (queryClient: QueryClient, odinId: string) => {
  await queryClient.invalidateQueries({ queryKey: ['connection-info', odinId] });
  await queryClient.invalidateQueries({ queryKey: ['detailed-connection-info', odinId] });
};
