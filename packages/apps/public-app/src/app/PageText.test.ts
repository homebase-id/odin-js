import { onlineManager, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceWhenDrawn, SCROLL_STORAGE_KEY } from './PageText';

const isThere = () => !remove.mock.calls.length;
const remove = vi.fn();
const scrollTo = vi.fn();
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

vi.stubGlobal('requestAnimationFrame', (next: () => void) => setTimeout(next, 16));
vi.stubGlobal('cancelAnimationFrame', (frame: number) => clearTimeout(frame));

let end = Infinity;
let listeners: Record<string, () => void> = {};
const listening = {
  addEventListener: (type: string, listener: () => void) => (listeners[type] = listener),
  removeEventListener: (type: string) => delete listeners[type],
};
let grow: () => void = () => undefined;
vi.stubGlobal(
  'ResizeObserver',
  class {
    constructor(private changed: () => void) {}
    observe = () => (grow = this.changed);
    disconnect = () => (grow = () => undefined);
  }
);

const visit = ({ y = 0, hasMoved = false, key = undefined as string | undefined }) => {
  const dataset = hasMoved ? { moved: '' } : {};
  const documentElement = {
    dataset,
    get scrollHeight() {
      return end + 800;
    },
  };
  vi.stubGlobal('document', { querySelector: () => ({ remove }), documentElement, body: {} });
  const location = { pathname: '/about' };
  const window = { ...listening, scrollY: y, innerHeight: 800, scrollTo, location };
  // No further than the page goes
  scrollTo.mockImplementation((_, to) => (window.scrollY = Math.min(to, end)));
  vi.stubGlobal('window', Object.assign(window, { history: { state: { key } } }));
};

beforeEach(() => {
  vi.useFakeTimers();
  remove.mockClear();
  scrollTo.mockClear();
  end = Infinity;
  listeners = {};
  visit({});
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

const store = (places?: object) => {
  const kept = { [SCROLL_STORAGE_KEY]: JSON.stringify(places ?? {}) } as Record<string, string>;
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept[key],
    setItem: (key: string, value: string) => (kept[key] = value),
  });
  return () => JSON.parse(kept[SCROLL_STORAGE_KEY]);
};
const takeOver = async () => {
  stop = replaceWhenDrawn(queryClient);
  await vi.advanceTimersByTimeAsync(50);
  expect(isThere()).toBe(false);
};

it.each([
  ['of a visitor who scrolled', { y: 1800, hasMoved: true }, {}, 1800],
  ['of one who scrolled back to the top', { hasMoved: true }, { '/about': 700 }, 0],
  ['the browser went to by itself', { y: 700 }, {}, 700],
  ['from before, below the end of the text', { y: 900 }, { '/about': 5000 }, 5000],
  ['from before, by its key', { y: 900, key: 'k' }, { '/about': 1, k: 5000 }, 5000],
  ['of a first visit', {}, {}, undefined],
  ['of a first visit, and not that of another page', {}, { '/links': 900 }, undefined],
])('keeps the place %s', async (_, how, places, expected) => {
  visit(how);
  const kept = store(places);
  await takeOver();

  expect(scrollTo.mock.calls).toEqual(expected === undefined ? [] : [[0, expected]]);
  const name = 'key' in how ? how.key : '/about';
  expect(kept()).toEqual({ ...places, [name]: expected });
  if (expected !== undefined)
    expect(scrollTo.mock.invocationCallOrder[0]).toBeGreaterThan(
      remove.mock.invocationCallOrder[0]
    );
});

it('keeps the place without a storage', async () => {
  visit({ y: 1800, hasMoved: true });
  vi.stubGlobal('sessionStorage', {
    getItem: () => {
      throw new Error('denied');
    },
  });
  await takeOver();
  expect(scrollTo.mock.calls).toEqual([[0, 1800]]);
});

describe('a place further down than the page goes yet', () => {
  const grownTo = async (to: number) => {
    end = to;
    scrollTo.mockClear();
    grow();
    await vi.advanceTimersByTimeAsync(20);
    return window.scrollY;
  };
  beforeEach(async () => {
    visit({});
    end = 1000;
    store({ '/about': 5000 });
    await takeOver();
    expect(window.scrollY).toBe(1000);
  });

  it('is gone to as the page grows, and then left alone', async () => {
    expect(await grownTo(3000)).toBe(3000);
    expect(await grownTo(9000)).toBe(5000);
    window.scrollTo(0, 4900);
    await vi.advanceTimersByTimeAsync(500);
    expect(window.scrollY).toBe(5000);
    expect(listeners).toEqual({});
    await grownTo(12000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('is not gone to before the page that grew is drawn once', async () => {
    end = 3000;
    grow();
    end = 9000;
    await vi.advanceTimersByTimeAsync(20);
    expect(window.scrollY).toBe(1000);
    expect(await grownTo(9000)).toBe(5000);
  });

  it.each(['wheel', 'touchmove', 'keydown', 'pointerdown'])(
    'is not, once the visitor moved by %s',
    async (type) => {
      await grownTo(3000);
      listeners[type]();
      await grownTo(9000);
      expect(scrollTo).not.toHaveBeenCalled();
    }
  );
});
