import { lazy, type ReactNode, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { HOME_ROOT_PATH, useDotYouClientContext, useSiteData } from '@homebase-id/common-app';
import { publicPageOf } from '@homebase-id/js-lib/public';
import { useVerifyToken } from '../../hooks/auth/useVerifyToken';
import { AUTO_LOGON_PARAM } from '../../hooks/auth/useAuth';
import { NotReady } from '../../app/PageText';

const ActiveSite = lazy(() => import('./ActiveSite'));

// The key react-router gives the place the document was loaded at
const LOADED_AT = window.history?.state?.key ?? 'default';
const LOADED_TIME = Date.now();

/** The page the owner's active site has at this address, else the route's own; `loading` until that is known */
export const OwnPageOr = ({ loading = <Outlet /> }: { loading?: ReactNode }) => {
  const { data, isFetched } = useSiteData();
  const { pathname } = useLocation();
  if (!data && !isFetched) return loading;

  const site = data?.home?.templateSettings?.site;
  if (!site || typeof site !== 'object') return <Outlet />;
  if (publicPageOf(site)) return pathname === HOME_ROOT_PATH ? <ServerPageOr /> : <Outlet />;
  return (
    <ActiveSite site={site}>
      <Outlet />
    </ActiveSite>
  );
};

/** The free page, which the server sends at `/`, or today's homepage when it has none */
const ServerPageOr = () => {
  const { dataUpdatedAt, refetch } = useSiteData();
  const { key, search } = useLocation();
  const client = useDotYouClientContext();
  // The browser can have a secret left from a session that is over
  const { data: isValid, isStale, isError } = useVerifyToken(client.isOwner());
  const [isAsked, setIsAsked] = useState(false);

  // To sign a visitor in the server sends the app, also when it has the page
  const isToSignIn = new URLSearchParams(search).has(AUTO_LOGON_PARAM);
  // Until the server has said whether it is over there is nothing to show; then this visitor goes on, or is signed out
  const isSession = isToSignIn && client.isAuthenticated() && !isError;
  const isElsewhere = key !== LOADED_AT || (isSession && !!isValid && !isStale);
  // It sent the app without a reason, so it has no page: settings from before that are old
  const isOld = !isElsewhere && !isToSignIn && !isAsked && dataUpdatedAt < LOADED_TIME;

  useEffect(() => {
    if (isElsewhere) window.location.replace(HOME_ROOT_PATH);
    else if (isOld) refetch().finally(() => setIsAsked(true));
  }, [isElsewhere, isOld, refetch]);

  return isElsewhere || isOld || isSession ? <NotReady /> : <Outlet />;
};
