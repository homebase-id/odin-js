import { useEffect, useLayoutEffect } from 'react';
import {
  onlineManager,
  type Query,
  type QueryClient,
  useIsRestoring,
  useQueryClient,
} from '@tanstack/react-query';

// Not a page's lists: those can take seconds, and load in the drawn page
const PAGE_QUERIES = ['site-data', 'biography', 'links', 'socials', 'channel', 'post'];
const isOfText = ({ queryKey }: Query) => PAGE_QUERIES.includes(queryKey[0] as string);
// A query that is off is pending and idle
const waitedFor = (queryClient: QueryClient) =>
  queryClient
    .getQueryCache()
    .findAll({ predicate: isOfText })
    .filter(({ state }) => state.status === 'pending' && state.fetchStatus !== 'idle')
    .map(({ queryHash }) => queryHash)
    .join();

// By its place: an article's heading "Page text" has the same id
const pageText = () => document.querySelector('body > #page-text');

let held = 0;
const hold = () => {
  held++;
  return () => void held--;
};

/** Keeps the server's text, in the place of what a page isn't drawn without */
export const NotReady = () => {
  useLayoutEffect(hold, []);
  return null;
};

const CHECK_EVERY = 25;
const MAX_WAIT = 20000;

// eslint-disable-next-line react-refresh/only-export-components
export const replaceWhenDrawn = (queryClient: QueryClient) => {
  let since = Date.now();
  let lastWaitedFor = '';
  let wasReady = false;
  const timer = setInterval(() => {
    const waiting = waitedFor(queryClient);
    if (held || waiting !== lastWaitedFor || !onlineManager.isOnline()) since = Date.now();
    lastWaitedFor = waiting;
    // A page that is not quite ready beats one that never comes
    const isReady = !held && (!waiting || Date.now() - since >= MAX_WAIT);
    // Twice, as a query has its answer a moment before the page is drawn with it, and that may ask for more
    if (isReady && wasReady) {
      clearInterval(timer);
      pageText()?.remove();
    }
    wasReady = isReady;
  }, CHECK_EVERY);
  return () => clearInterval(timer);
};

/** Takes the server's text away once the page is drawn. To stand in the page's Suspense */
export const ReplacePageText = () => {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  useEffect(
    () => (isRestoring ? undefined : replaceWhenDrawn(queryClient)),
    [queryClient, isRestoring]
  );
  return null;
};
