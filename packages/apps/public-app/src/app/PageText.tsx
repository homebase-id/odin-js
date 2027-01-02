import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router-dom';
import {
  onlineManager,
  type Query,
  type QueryClient,
  useIsRestoring,
  useQueryClient,
} from '@tanstack/react-query';
import { countAsMoved } from '../hooks/moved/useHasMoved';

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
export const useIsPageText = () =>
  useSyncExternalStore(
    listen,
    () => !!pageText(),
    () => false
  );

export const SCROLL_STORAGE_KEY = 'scroll-positions';
/** A document is always loaded at the key 'default', so that place goes by its address */
// eslint-disable-next-line react-refresh/only-export-components
export const placeOf = ({ key, pathname }: { key: string; pathname: string }) =>
  key === 'default' ? pathname : key;
let stayedAt: string | undefined;

/** Whether an address's #hash still says where to go: not behind the text, nor once the visitor went elsewhere in it */
// eslint-disable-next-line react-refresh/only-export-components
export const useFollowsHash = () => {
  const isPageText = useIsPageText();
  const location = useLocation();
  return !isPageText && placeOf(location) !== stayedAt;
};

const placeNow = () =>
  placeOf({ key: window.history.state?.key ?? 'default', pathname: window.location.pathname });

const BY_HAND = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
const KEPT_FOR = 10000;
/** Goes to where the visitor was, and again whenever the page gets another size: lists load on, and measure their posts */
const keepAt = (y: number) => {
  const page = placeNow();
  /** Where that left the page, once it is told: in the same moment a list can go back to where it was */
  let at: number | undefined;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    observer.disconnect();
    window.removeEventListener('scroll', onScroll);
    BY_HAND.forEach((type) => window.removeEventListener(type, stop));
  };
  const go = () => {
    if (placeNow() !== page) return stop();
    const from = window.scrollY;
    window.scrollTo(0, y);
    if (window.scrollY !== from) at = undefined;
  };
  // Some ways to scroll say nothing else. By itself a list moves the page less than a screen, as it measures its posts
  const onScroll = () => {
    at ??= window.scrollY;
    const end = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY < Math.min(at, end) - window.innerHeight) stop();
  };
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(go);
  });
  const timer = setTimeout(stop, KEPT_FOR);
  BY_HAND.forEach((type) => window.addEventListener(type, stop, { passive: true }));
  go();
  observer.observe(document.body);
  window.addEventListener('scroll', onScroll, { passive: true });
  countAsMoved();
};

const takeOver = () => {
  // index.html listens for it from the start
  const hasMoved = 'moved' in document.documentElement.dataset;
  const place = placeNow();
  let to = window.scrollY;
  try {
    const places = JSON.parse(sessionStorage.getItem(SCROLL_STORAGE_KEY) ?? '{}');
    // The browser goes back by itself, but no further than the text
    if (!hasMoved) to = Math.max(to, places[place] ?? 0);
    places[place] = hasMoved ? to : to || undefined;
    sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(places));
  } catch {
    // No storage, so no place from before
  }
  if (hasMoved || to) stayedAt = place;

  pageText()?.remove();
  // The router starts at the top, and goes to the place a frame later
  flushSync(() => listeners.forEach((listener) => listener()));
  if (hasMoved) window.scrollTo(0, to);
  else if (to) keepAt(to);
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
      if (pageText()) takeOver();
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
