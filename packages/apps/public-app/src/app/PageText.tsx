import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import {
  notifyManager,
  type Query,
  type QueryClient,
  useIsRestoring,
  useQueryClient,
} from '@tanstack/react-query';

// Not a page's lists: those can take seconds, and load in the drawn page
const PAGE_QUERIES = ['site-data', 'biography', 'links', 'socials', 'channel', 'post'];
const isOfText = ({ queryKey }: Query) => PAGE_QUERIES.includes(queryKey[0] as string);
// A query that is off is pending and idle
const isWaitingFor = (queryClient: QueryClient) =>
  queryClient
    .getQueryCache()
    .findAll({ predicate: isOfText })
    .some(({ state }) => state.status === 'pending' && state.fetchStatus !== 'idle');

// By its place: an article's heading "Page text" has the same id
const pageText = () => document.querySelector('body > #page-text');

let held = 0;
const listeners = new Set<() => void>();
const hold = (by: 1 | -1) => {
  held += by;
  listeners.forEach((listener) => listener());
};
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Keeps the server's text, in the place of what a page isn't drawn without */
export const NotReady = () => {
  useLayoutEffect(() => {
    hold(1);
    return () => hold(-1);
  }, []);
  return null;
};

/** Takes the server's text away once the page is drawn. To stand in the page's Suspense */
export const ReplacePageText = () => {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const isWaiting = useSyncExternalStore(
    (listener) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(listener)),
    () => !!pageText() && isWaitingFor(queryClient)
  );
  const isHeld = useSyncExternalStore(listen, () => held > 0);

  useEffect(() => {
    if (isRestoring || isHeld || isWaiting) return;
    // A query has its answer a moment before the page is drawn with it, and that may ask for more
    const timer = setTimeout(() => {
      if (!held && !isWaitingFor(queryClient)) pageText()?.remove();
    });
    return () => clearTimeout(timer);
  }, [queryClient, isRestoring, isHeld, isWaiting]);

  return null;
};
