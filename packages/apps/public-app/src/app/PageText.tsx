import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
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

const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** Whether the server's text is still on the screen, and the app behind it */
// eslint-disable-next-line react-refresh/only-export-components
export const useIsPageText = () => useSyncExternalStore(listen, () => !!pageText());

export const SCROLL_STORAGE_KEY = 'scroll-positions';

// eslint-disable-next-line react-refresh/only-export-components
export const handOverScroll = () => {
  const positions = JSON.parse(sessionStorage.getItem(SCROLL_STORAGE_KEY) ?? '{}');
  // As react-router names the place the document was loaded at
  const place = window.history.state?.key ?? 'default';
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const saved: number | undefined = visit?.type === 'navigate' ? undefined : positions[place];
  const { scrollHeight, clientHeight } = document.documentElement;
  const y = window.scrollY;
  // The browser goes back to it as far as the text is long enough
  const isBack =
    saved !== undefined && Math.abs(y - Math.min(saved, scrollHeight - clientHeight)) < 2;
  const to = isBack || !y ? saved : y;
  sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify({ ...positions, [place]: to }));
  return to;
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
      if (!pageText()) return;
      let to: number | undefined = window.scrollY;
      try {
        to = handOverScroll();
      } catch {
        // No storage, so no place from before either
      }
      pageText()?.remove();
      // The router's scrolling starts at the top, and goes to the place a frame later
      flushSync(() => listeners.forEach((listener) => listener()));
      if (to) window.scrollTo(0, to);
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
