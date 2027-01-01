import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  notifyManager,
  type Query,
  type QueryClient,
  useIsRestoring,
  useQueryClient,
} from '@tanstack/react-query';

/** What the server's text is made of: the page is ready once it has asked for these and got them */
// eslint-disable-next-line react-refresh/only-export-components
export const TEXT_QUERIES = [
  'site-data',
  'biography',
  'links',
  'socials',
  'channels',
  'channel',
  'posts',
  'post',
  'active-connections',
  'following',
];
const isOfText = ({ queryKey }: Query) => TEXT_QUERIES.includes(queryKey[0] as string);
// Asked for and not there; one that is off isn't asked for, and one that waits for the network is
const isWaitingFor = (queryClient: QueryClient) =>
  queryClient
    .getQueryCache()
    .findAll({ predicate: isOfText })
    .some(({ state }) => state.status === 'pending' && state.fetchStatus !== 'idle');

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

/** In the place of a page that is still to come, for a reason of its own */
export const NotReady = () => {
  useLayoutEffect(() => {
    hold(1);
    return () => hold(-1);
  }, []);
  return null;
};

/**
 * Takes the server's text of the page away, which shows the app (index.html). To stand after the page, in the same
 * Suspense: until what the page is drawn with has loaded, its effects don't run.
 */
export const ReplacePageText = () => {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const isWaiting = useSyncExternalStore(
    (listener) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(listener)),
    () => isWaitingFor(queryClient)
  );
  const isHeld = useSyncExternalStore(listen, () => held > 0);

  // Suspense hides the page again when what it got needs another part of the app, and shows it once that is there
  const isShown = useRef(false);
  const [timesShown, setTimesShown] = useState(0);
  useLayoutEffect(() => {
    isShown.current = true;
    setTimesShown((times) => times + 1);
    return () => {
      isShown.current = false;
    };
  }, []);

  useEffect(() => {
    if (isRestoring || isHeld || isWaiting) return;
    // A query has its answer a moment before the page is drawn with it, and the page may then ask for more
    const timer = setTimeout(() => {
      if (isShown.current && !isWaitingFor(queryClient))
        document.getElementById('page-text')?.remove();
    });
    return () => clearTimeout(timer);
  }, [queryClient, timesShown, isRestoring, isHeld, isWaiting]);

  return null;
};
