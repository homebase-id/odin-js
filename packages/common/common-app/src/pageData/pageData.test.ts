import { dehydrate, hydrate, QueryClient } from '@tanstack/react-query';
import { ApiType, DotYouClient } from '@homebase-id/js-lib/core';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const location = { hostname: 'sam.example', pathname: '/', search: '' };
  vi.stubGlobal('window', { location, btoa, atob });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('fetch', async () => {
    throw new Error('offline');
  });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
const { seedPageData } = await import('./pageData');
const { fileHeaderQueryKey } = await import('@homebase-id/ui-lib');
const { GetFile } = await import('@homebase-id/js-lib/public');

const ID = 'a1000000-0000-4000-8000-000000000001';
const file = (content: object, more: object = {}) => ({
  fileId: 'f',
  fileMetadata: {
    created: 1,
    updated: 1,
    isEncrypted: false,
    payloads: [],
    ...more,
    appData: { uniqueId: ID, fileType: 103, content: JSON.stringify(content) },
  },
});
const post = file({ id: 'p', caption: 'Start with...' }, { payloads: [{ key: 'pst_text' }] });
const data = (more: object = {}) =>
  JSON.parse(
    JSON.stringify({
      siteData: [
        {
          name: 'name',
          files: [{ header: file({ id: 'n', data: { displayName: 'Sam' } }), payloads: [] }],
        },
        { name: ID, files: [{ header: file({ name: 'News', slug: 'news' }), payloads: [] }] },
      ],
      channel: { header: file({ name: 'News', slug: 'news' }), payloads: {} },
      post: { header: post, payloads: { pst_text: { caption: 'Start with the onions' } } },
      isSignedOut: true,
      ...more,
    })
  );
const PATH = '/posts/news/stew';
const seed = async (hostIdentity: string, signedIn = false, more: object = {}) => {
  window.location.hostname = hostIdentity;
  const queryClient = new QueryClient();
  const dotYouClient = new DotYouClient({
    hostIdentity,
    api: ApiType.Guest,
    sharedSecret: signedIn ? new Uint8Array(16) : undefined,
  });
  await seedPageData(queryClient, dotYouClient, data(more), PATH);
  return { queryClient, dotYouClient };
};
const postOf = (queryClient: QueryClient, host: string) =>
  queryClient.getQueryData<{ fileMetadata: { appData: { content: { caption: string } } } }>([
    'post',
    host,
    ID,
    'stew',
  ])?.fileMetadata.appData.content.caption;

it('has a post with its full text, under the address it was opened at', async () => {
  const { queryClient } = await seed('a.sam.example');
  expect(postOf(queryClient, 'a.sam.example')).toBe('Start with the onions');
  expect(queryClient.getQueryData(['verify-public-token'])).toBe(false);
  expect(queryClient.getQueryData(['site-data'])).toMatchObject({ owner: { displayName: 'Sam' } });
});

it('has the header of each post, for its pictures and videos', async () => {
  const listed = { ...file({ id: 'l' }), fileId: 'listed' };
  const { queryClient } = await seed('f.sam.example', false, {
    posts: { results: [{ name: ID, searchResults: [listed] }] },
  });
  for (const fileId of ['f', 'listed'])
    expect(queryClient.getQueryData(fileHeaderQueryKey(fileId))).toMatchObject({ fileId });
});

it('leaves a post whose text isn’t there to be asked for', async () => {
  const { queryClient } = await seed('b.sam.example', false, {
    post: { header: post, payloads: {} },
  });
  expect(postOf(queryClient, 'b.sam.example')).toBeUndefined();
});

it('gives someone who is signed in only the published file: they can see more', async () => {
  const { queryClient, dotYouClient } = await seed('c.sam.example', true);
  expect(queryClient.getQueryCache().getAll()).toEqual([]);
  expect((await GetFile(dotYouClient, 'sitedata.json')).has('name')).toBe(true);
});

it('asks whether someone is signed in when they sent a cookie', async () => {
  const { queryClient } = await seed('d.sam.example', false, { isSignedOut: false });
  expect(queryClient.getQueryState(['verify-public-token'])).toBeUndefined();
});

it('goes before what the browser kept of an earlier visit', async () => {
  const earlier = new QueryClient();
  earlier.setQueryData(['site-data'], 'old', { updatedAt: Date.now() - 60_000 });
  const { queryClient } = await seed('e.sam.example');
  hydrate(queryClient, dehydrate(earlier));
  expect(queryClient.getQueryData(['site-data'])).not.toBe('old');
});
