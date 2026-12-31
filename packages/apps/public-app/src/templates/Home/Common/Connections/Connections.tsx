import { useEffect, useState } from 'react';
import {
  LoadingBlock,
  SubtleMessage,
  t,
  useActiveConnections,
  useFollowingInfinite,
} from '@homebase-id/common-app';

import { Pager, IdentityTeaser } from '@homebase-id/common-app';

type Section = 'connections' | 'following';
const GRID = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3';

const Connections = ({
  className,
  include = ['connections', 'following'],
  gridClassName = GRID,
  limit,
}: {
  className?: string;
  include?: Section[];
  gridClassName?: string;
  // Without one, the lists have pages
  limit?: number;
}) => {
  return (
    <div className={`${className ?? ''} grid grid-flow-row gap-8`}>
      {include.includes('connections') ? (
        <ConnectionSection gridClassName={gridClassName} limit={limit} />
      ) : null}
      {include.includes('following') ? (
        <FollowingSection gridClassName={gridClassName} limit={limit} />
      ) : null}
    </div>
  );
};

const PAGE_SIZE = 30;

// Whether the sections have anyone, undefined until that is known, from the queries they make themselves
// eslint-disable-next-line react-refresh/only-export-components
export const useHasConnections = () => {
  const { data, isFetched } = useActiveConnections({ pageSize: PAGE_SIZE }).fetch;
  return isFetched ? !!data?.pages[0]?.results.length : undefined;
};
// eslint-disable-next-line react-refresh/only-export-components
export const useHasFollowing = () => {
  const { data, isFetched } = useFollowingInfinite().fetch;
  return isFetched ? !!data?.pages[0]?.results.length : undefined;
};

const ConnectionSection = ({ gridClassName, limit }: { gridClassName: string; limit?: number }) => {
  const [activePage, setActivePage] = useState(1);
  const {
    data: connections,
    isFetched: connectionsFetched,
    isLoading: connectionsLoading,
    hasNextPage: hasNextPageOnServer,
    fetchNextPage,
    isFetchedAfterMount,
  } = useActiveConnections({
    pageSize: PAGE_SIZE,
  }).fetch;

  useEffect(() => {
    if (!isFetchedAfterMount) return;

    if (connections?.pages[activePage - 1]) {
      // already have that
    } else {
      fetchNextPage();
    }
  }, [activePage, isFetchedAfterMount]);

  const hasNextPage = connections?.pages[activePage] || hasNextPageOnServer;

  if (connectionsFetched && (!connections?.pages.length || !connections.pages[0].results.length))
    return <SubtleMessage>{t('No connections')}</SubtleMessage>;

  return (
    <div>
      <div className="mb-4 flex flex-row">
        <h2 className="text-xl">{t('Connections')}</h2>
        {limit ? null : (
          <Pager
            totalPages={hasNextPage ? activePage + 1 : activePage}
            setPage={setActivePage}
            currentPage={activePage}
            className="ml-auto"
          />
        )}
      </div>
      <div className="py-2">
        {connectionsFetched &&
        connections?.pages?.length &&
        connections?.pages[activePage - 1]?.results?.length ? (
          <div className={gridClassName}>
            {connections?.pages[activePage - 1].results
              .slice(0, limit)
              .map((item, index) => (
                <IdentityTeaser key={index} odinId={item?.odinId} className="p-2" />
              ))}
          </div>
        ) : connectionsLoading ? (
          <div className={gridClassName}>
            {Array.from(Array(limit ?? PAGE_SIZE)).map((_val, index) => (
              <LoadingBlock key={index} className="h-24 w-full" />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const FollowingSection = ({ gridClassName, limit }: { gridClassName: string; limit?: number }) => {
  const {
    data: identitiesIFollow,
    isFetched: identitiesFetched,
    isLoading: identitiesLoading,
    hasNextPage: hasNextPageOnServer,
    fetchNextPage,
    isFetchedAfterMount,
  } = useFollowingInfinite().fetch;

  const flattenedIdentities = identitiesIFollow?.pages.flatMap((page) => page?.results);

  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!isFetchedAfterMount) return;

    if (identitiesIFollow?.pages[currentPage - 1]) {
      // already have that
    } else {
      fetchNextPage();
    }
  }, [currentPage, isFetchedAfterMount]);

  const hasNextPage = identitiesIFollow?.pages[currentPage] || hasNextPageOnServer;

  if (
    identitiesFetched &&
    (!identitiesIFollow?.pages.length || !identitiesIFollow.pages[0].results.length)
  )
    return null;

  return (
    <div>
      <div className="mb-4 flex flex-row">
        <h2 className="text-xl">{t('Following')}</h2>
        {limit ? null : (
          <Pager
            currentPage={currentPage}
            setPage={setCurrentPage}
            totalPages={hasNextPage ? currentPage + 1 : currentPage}
            className="ml-auto"
          />
        )}
      </div>
      <div className="py-2">
        {flattenedIdentities?.length ? (
          <div className={gridClassName}>
            {flattenedIdentities.slice(0, limit).map((item, index) => {
              if (!item) return null;
              return <IdentityTeaser key={index} odinId={item} className="p-2" />;
            })}
          </div>
        ) : identitiesLoading ? (
          <div className={gridClassName}>
            {Array.from(Array(limit ?? PAGE_SIZE)).map((_val, index) => (
              <LoadingBlock key={index} className="h-24 w-full" />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default Connections;
