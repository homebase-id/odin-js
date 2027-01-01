import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useLoadOn } from '../posts/useLoadOn';

const BY_HAND = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
const SETTLED_AFTER = 500;

/** Where the visitor was on a page that isn't long enough for it yet, and how far down it is now */
let place: { y: number; at: number; page: string } | undefined;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const pageNow = () => `${window.history.state?.key} ${window.location.pathname}`;
const placeNow = () => (place?.page === pageNow() ? place : undefined);
/** Until then a list stays where it is, also while it measures its posts */
export const isReachingPlace = () => !!placeNow();

const forget = () => {
  place = undefined;
  BY_HAND.forEach((type) => window.removeEventListener(type, forget));
  window.removeEventListener('scroll', onScroll);
  listeners.forEach((listener) => listener());
};
// Some scrollbars say nothing else when they are dragged
const onScroll = () => {
  const end = document.documentElement.scrollHeight - window.innerHeight;
  const isOurs = (y: number) => Math.abs(window.scrollY - Math.min(y, end)) < 2;
  if (!place || !(isOurs(place.at) || isOurs(place.y))) forget();
};

const goThere = (to: { y: number; at: number }) => {
  window.scrollTo(0, to.y);
  to.at = window.scrollY;
  return to.at >= to.y - 1;
};

/** Goes to a place, and keeps it for a list to load on to, until the visitor moves or goes to another page */
export const goToPlace = (y: number) => {
  const to = { y, at: 0, page: pageNow() };
  if (goThere(to)) return;
  place = to;
  BY_HAND.forEach((type) => window.addEventListener(type, forget, { passive: true }));
  window.addEventListener('scroll', onScroll, { passive: true });
  listeners.forEach((listener) => listener());
};

/** Goes on to the place with what the list has now; whether more is needed for it */
export const reachPlace = (hasMore: boolean) => {
  const to = placeNow();
  if (!to) return false;
  const isThere = goThere(to);
  if (!isThere && !hasMore) forget();
  return !isThere && hasMore;
};

/** Loads a list on until the page is long enough for where the visitor was */
export const useReachPlace = (list: {
  /** What its query has, which is another when there is more */
  data: unknown;
  hasMore: boolean;
  isFetching: boolean;
  loadMore: () => Promise<unknown>;
}) => {
  const { data, hasMore, isFetching, loadMore } = list;
  const to = useSyncExternalStore(listen, placeNow, () => undefined);
  const [isShort, setIsShort] = useState(false);
  useLayoutEffect(() => {
    const isToGoOn = reachPlace(hasMore || isFetching);
    setIsShort(isToGoOn);
    if (!to || isToGoOn) return;
    const settled = setTimeout(forget, SETTLED_AFTER);
    return () => clearTimeout(settled);
  }, [to, data, hasMore, isFetching]);
  useLoadOn(isShort && hasMore, data, isFetching, loadMore);
};
