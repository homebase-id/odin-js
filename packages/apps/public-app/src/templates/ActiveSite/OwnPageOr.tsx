import { lazy, type ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { useSiteData } from '@homebase-id/common-app';

const ActiveSite = lazy(() => import('./ActiveSite'));

/** The page the owner's active site has at this address, else the route's own; `loading` until that is known */
export const OwnPageOr = ({ loading = <Outlet /> }: { loading?: ReactNode }) => {
  const { data, isFetched } = useSiteData();
  if (!data && !isFetched) return loading;

  const site = data?.home?.templateSettings?.site;
  if (!site || typeof site !== 'object') return <Outlet />;
  return (
    <ActiveSite site={site}>
      <Outlet />
    </ActiveSite>
  );
};
