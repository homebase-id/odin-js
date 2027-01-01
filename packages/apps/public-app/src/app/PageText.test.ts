import { onlineManager, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handOverScroll, replaceWhenDrawn, SCROLL_STORAGE_KEY } from './PageText';

const isThere = () => !remove.mock.calls.length;
const remove = vi.fn();
let queryClient: QueryClient;
let stop: () => void;

const ask = (key: string) => {
  let answer: (data: unknown) => void = () => undefined;
  queryClient.prefetchQuery({
    queryKey: [key],
    queryFn: () => new Promise((resolve) => (answer = resolve)),
  });
  return async (data: unknown) => {
    answer(data);
    await vi.advanceTimersByTimeAsync(0);
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  remove.mockClear();
  vi.stubGlobal('document', { querySelector: () => ({ remove }) });
  vi.stubGlobal('window', { scrollY: 0 });
  queryClient = new QueryClient();
});
afterEach(() => {
  stop?.();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

it('goes once the page has asked for nothing more', async () => {
  const channel = ask('channel');
  stop = replaceWhenDrawn(queryClient);
  await vi.advanceTimersByTimeAsync(3000);
  expect(isThere()).toBe(true);

  // The page asks for the post with the channel's answer
  await vi.advanceTimersByTimeAsync(24);
  await channel('a channel');
  await vi.advanceTimersByTimeAsync(1);
  const post = ask('post');
  await vi.advanceTimersByTimeAsync(3000);
  expect(isThere()).toBe(true);

  await post('a post');
  await vi.advanceTimersByTimeAsync(50);
  expect(isThere()).toBe(false);
});

it('goes after a query that starts late and is answered without a word', async () => {
  stop = replaceWhenDrawn(queryClient);
  await vi.advanceTimersByTimeAsync(26);
  const late = ask('links');
  await vi.advanceTimersByTimeAsync(100);
  expect(isThere()).toBe(true);

  vi.spyOn(queryClient.getQueryCache(), 'notify').mockImplementation(() => undefined);
  await late('links');
  await vi.advanceTimersByTimeAsync(50);
  expect(isThere()).toBe(false);
});

it('doesn’t wait for a list, or for a query that is off', async () => {
  ask('posts');
  queryClient.getQueryCache().build(queryClient, { queryKey: ['post'], enabled: false } as never);
  stop = replaceWhenDrawn(queryClient);
  await vi.advanceTimersByTimeAsync(50);
  expect(isThere()).toBe(false);
});

it('goes after twenty seconds without an answer, which don’t count offline', async () => {
  const channel = ask('channel');
  stop = replaceWhenDrawn(queryClient);
  await vi.advanceTimersByTimeAsync(15000);
  ask('post');
  await channel('a channel');
  await vi.advanceTimersByTimeAsync(15000);
  onlineManager.setOnline(false);
  await vi.advanceTimersByTimeAsync(60000);
  onlineManager.setOnline(true);
  await vi.advanceTimersByTimeAsync(19000);
  expect(isThere()).toBe(true);

  await vi.advanceTimersByTimeAsync(1100);
  expect(isThere()).toBe(false);
});

it.each([
  // The visitor scrolled the text, or didn't
  ['navigate', 1800, undefined, 1800],
  ['navigate', 0, undefined, undefined],
  // The router has an older page's place under the same name
  ['navigate', 0, 900, undefined],
  // The browser went back to the place, as far as the text goes
  ['reload', 700, 700, 700],
  ['back_forward', 2000, 5000, 5000],
  ['reload', 0, 700, 700],
  // And then the visitor scrolled on
  ['reload', 1200, 700, 1200],
])('hands over the place in the page: %s at %s, saved %s', (type, scrollY, saved, expected) => {
  const store: Record<string, string> = {
    [SCROLL_STORAGE_KEY]: JSON.stringify({ here: saved, other: 5 }),
  };
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store[key],
    setItem: (key: string, value: string) => (store[key] = value),
  });
  vi.stubGlobal('window', { scrollY, history: { state: { key: 'here' } } });
  vi.stubGlobal('document', { documentElement: { scrollHeight: 2800, clientHeight: 800 } });
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type }] as never);
  expect(handOverScroll()).toBe(expected);
  expect(JSON.parse(store[SCROLL_STORAGE_KEY])).toEqual({ here: expected, other: 5 });
});
