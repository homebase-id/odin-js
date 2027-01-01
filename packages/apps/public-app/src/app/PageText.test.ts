import { onlineManager, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { replaceWhenDrawn } from './PageText';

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
  queryClient = new QueryClient();
});
afterEach(() => {
  stop();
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
