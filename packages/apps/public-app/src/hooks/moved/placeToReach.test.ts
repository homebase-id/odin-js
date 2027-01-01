import { beforeEach, expect, it, vi } from 'vitest';
import { goToPlace, isReachingPlace, reachPlace } from './placeToReach';

let height = 0;
let listeners: Record<string, () => void> = {};
const window = {
  innerHeight: 800,
  scrollY: 0,
  // No further than the page goes, and heard of a little later
  scrollTo: (_: number, y: number) => (window.scrollY = Math.min(y, height - 800)),
  location: { pathname: '/posts/news' },
  history: { state: { key: 'a' } },
  addEventListener: (type: string, listener: () => void) => (listeners[type] = listener),
  removeEventListener: (type: string) => delete listeners[type],
};
vi.stubGlobal('window', window);
vi.stubGlobal('document', {
  documentElement: {
    get scrollHeight() {
      return height;
    },
  },
});
const moveTo = (y: number) => {
  window.scrollTo(0, y);
  listeners.scroll?.();
};

beforeEach(() => {
  listeners = {};
  height = 3000;
  window.location.pathname = '/posts/news';
  window.scrollY = 0;
  goToPlace(5000);
  expect(window.scrollY).toBe(2200);
  expect(isReachingPlace()).toBe(true);
});

it('asks for more until the page is long enough, over several times', () => {
  listeners.scroll();
  expect(reachPlace(true)).toBe(true);
  height = 4000;
  expect(reachPlace(true)).toBe(true);
  expect(window.scrollY).toBe(3200);
  height = 9000;
  expect(reachPlace(true)).toBe(false);
  expect(window.scrollY).toBe(5000);
});

it('asks for more when what is there fits in the window, where nothing scrolls', () => {
  height = 800;
  window.scrollY = 0;
  goToPlace(5000);
  expect(window.scrollY).toBe(0);
  expect(reachPlace(true)).toBe(true);
});

it('is over at once when the page is long enough', () => {
  height = 9000;
  moveTo(0);
  goToPlace(4000);
  expect(window.scrollY).toBe(4000);
  expect(isReachingPlace()).toBe(false);
});

it.each<[string, () => unknown]>([
  ['there is no more', () => reachPlace(false)],
  ['the visitor goes to another page', () => (window.location.pathname = '/about')],
  ['the page is scrolled by something else', () => moveTo(1500)],
  ...['wheel', 'touchmove', 'keydown', 'pointerdown'].map((type): [string, () => unknown] => [
    type,
    () => listeners[type](),
  ]),
])('is over when %s', (_, happens) => {
  happens();
  expect(isReachingPlace()).toBe(false);
  const { scrollY } = window;
  height = 9000;
  expect(reachPlace(true)).toBe(false);
  expect(window.scrollY).toBe(scrollY);
});

it('goes on when the page got shorter by itself', () => {
  height = 2000;
  moveTo(5000);
  expect(isReachingPlace()).toBe(true);
});
