import { lazy, type ReactNode, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { HOME_ROOT_PATH, useSiteData } from '@homebase-id/common-app';
import { publicPageOf } from '../../freePage/publicPageOf';

const ActiveSite = lazy(() => import('./ActiveSite'));

// The key react-router gives the place the document was loaded at
const LOADED_AT = window.history?.state?.key ?? 'default';

/** The page the owner's active site has at this address, else the route's own; `loading` until that is known */
export const OwnPageOr = ({ loading = <Outlet /> }: { loading?: ReactNode }) => {
  const { data, isFetched } = useSiteData();
  const { pathname, key } = useLocation();
  if (!data && !isFetched) return loading;

  const site = data?.home?.templateSettings?.site;
  if (!site || typeof site !== 'object') return <Outlet />;
  // The server sends a free page at `/`; when it sent the app there instead, it has none
  if (publicPageOf(site))
    return pathname === HOME_ROOT_PATH && key !== LOADED_AT ? <LoadHomepage /> : <Outlet />;
  return (
    <ActiveSite site={site}>
      <Outlet />
    </ActiveSite>
  );
};

const LoadHomepage = () => {
  useEffect(() => window.location.replace(HOME_ROOT_PATH), []);
  return null;
};
