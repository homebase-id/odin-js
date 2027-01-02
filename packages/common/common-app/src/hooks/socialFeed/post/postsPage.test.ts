import { beforeEach, expect, it, vi } from 'vitest';
import { ApiType, DotYouClient, QueryBatchResponseResult } from '@homebase-id/js-lib/core';
import { fetchPostsPage, firstPageOf, PostsPage, takePage } from './postsPage';

type Stored = { caption: string; date: number; row: number; isOld?: boolean };
const ID = (n: number) => `a1000000-0000-4000-8000-00000000000${n}`;
const dotYouClient = new DotYouClient({ hostIdentity: 'sam.example', api: ApiType.Guest });

let channels: Record<string, Stored[]>;
let asked: { drive: string; cursor?: string }[];

// As the server: newest first, those of the same moment by their row, and a cursor right after the last one
const query = (drive: string, count: number, cursor?: string): QueryBatchResponseResult => {
  const after = cursor && JSON.parse(cursor);
  const sorted = channels[drive]
    .toSorted((a, b) => b.date - a.date || b.row - a.row)
    .filter(
      ({ date, row }) => !after || date < after.date || (date === after.date && row < after.row)
    );
  const found = sorted.slice(0, count);
  const last = found.at(-1);
  return {
    name: drive.replace(/-/g, ''),
    queryTime: 1,
    includeMetadataHeader: true,
    searchResults: found.map(({ caption, date, isOld }) => ({
      fileId: `${drive} ${caption}`,
      fileMetadata: {
        created: 1,
        updated: 1,
        isEncrypted: false,
        payloads: isOld ? [{ key: 'dflt_key' }] : [],
        appData: {
          userDate: date,
          tags: [drive],
          content: isOld ? '' : JSON.stringify({ id: caption, caption, type: 'Tweet' }),
        },
      },
    })) as never,
    cursorState: last ? JSON.stringify({ date: last.date, row: last.row }) : '',
    hasMoreRows: found.length < sorted.length,
  };
};

beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const drive = /\/drives\/([^/]*)\/files\/query-batch/.exec(request.url)?.[1];
    if (!drive) throw new Error(`Only for posts, not ${request.url}`);
    const { cursorState, maxRecords } = (await request.json()).resultOptionsRequest;
    asked.push({ drive, cursor: cursorState });
    return Response.json(query(drive, maxRecords, cursorState));
  });
  vi.stubGlobal('window', { location: { hostname: 'sam.example' }, btoa, atob });
  vi.stubGlobal('localStorage', { getItem: () => null });
});

/** Every page after the first, as scrolling down to the end asks for them */
const scrollOn = async (first: PostsPage) => {
  const pages = [first];
  for (let rest = first.cursorState; rest; ) {
    const page = await fetchPostsPage({ dotYouClient, isAuthenticated: false, rest });
    pages.push(page);
    rest = page.cursorState;
  }
  return pages;
};
const idsOf = (pages: PostsPage[]) => pages.flatMap(({ results }) => results.map((p) => p.fileId));
const datesOf = (pages: PostsPage[]) =>
  pages.flatMap(({ results }) => results.map((p) => p.fileMetadata.appData.userDate as number));

it('goes on from the page’s posts, each once and in order, over many channels', async () => {
  // One with most of them, some with a few spread out, one whose posts are all older, one without any; many at one moment
  channels = Object.fromEntries(
    [100, 7, 3, 35, 0].map((count, n) => [
      ID(n + 1),
      Array.from({ length: count }, (_, i) => ({
        caption: `${i}`,
        date: n === 3 ? 500 - Math.floor(i / 3) : 1000 - Math.floor((i * (n * n * 9 + 1)) / 2),
        row: i,
      })),
    ])
  );
  const all = Object.keys(channels).flatMap((id) =>
    channels[id].map((post) => ({ ...post, id: `${id} ${post.caption}` }))
  );
  // What the server sends with the page: the ten newest, each channel's cursor after its own last one of them
  const newest = Object.keys(channels)
    .flatMap((id) => channels[id].map((post) => ({ id, post })))
    .toSorted((a, b) => b.post.date - a.post.date || b.post.row - a.post.row)
    .slice(0, 10);
  const first = await firstPageOf(dotYouClient, {
    results: Object.keys(channels).map((id) => {
      const count = newest.filter((post) => post.id === id).length;
      const none = { ...query(id, 1), searchResults: [], cursorState: JSON.stringify(null) };
      return count ? query(id, count) : { ...none, hasMoreRows: channels[id].length > 0 };
    }),
  });
  expect(first.results).toHaveLength(10);
  expect(asked).toEqual([]);

  const pages = await scrollOn(first);

  expect(idsOf(pages).toSorted()).toEqual(all.map(({ id }) => id).toSorted());
  expect(datesOf(pages)).toEqual(all.map(({ date }) => date).toSorted((a, b) => b - a));
  pages.slice(1).forEach(({ results }) => expect(results.length).toBeLessThanOrEqual(30));
  expect(asked.filter(({ drive }) => drive === ID(5))).toEqual([]);
});

it('has an old post without its text, and asks for nothing more', async () => {
  channels = { [ID(1)]: [{ caption: 'Old', date: 2, row: 1, isOld: true }] };
  const { results } = await fetchPostsPage({
    dotYouClient,
    isAuthenticated: true,
    channelId: ID(1),
  });
  expect(results).toHaveLength(1);
  expect(asked).toHaveLength(1);
});

it('keeps back what another channel can still have a newer one than', () => {
  const post = (fileId: string, userDate: number) =>
    ({ fileId, fileMetadata: { appData: { userDate } } }) as never;
  const page = takePage({
    busy: { posts: [post('a', 9), post('b', 8)], hasMore: true, cursorState: 'after b' },
    quiet: { posts: [post('c', 9), post('d', 3)], hasMore: true, cursorState: 'after d' },
    done: { posts: [post('e', 8), post('f', 5)], hasMore: false },
  });
  expect(page.results.map(({ fileId }) => fileId)).toEqual(['a', 'c', 'b', 'e']);
  expect(
    Object.values(page.cursorState!).map(({ posts }) => posts.map(({ fileId }) => fileId))
  ).toEqual([[], ['d'], ['f']]);
});
