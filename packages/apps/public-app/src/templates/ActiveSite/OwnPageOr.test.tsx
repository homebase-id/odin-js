import { Suspense } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { OwnPageOr } from './OwnPageOr';

let answer: object = {};
let isSignedIn = false;
let token: { data?: boolean; isStale: boolean; isError?: boolean } = { isStale: true };
let effects: (() => void)[] = [];
const replace = vi.fn();
vi.hoisted(() => {
  vi.stubGlobal('window', { btoa, location: { hostname: 'frodo.dotyou.cloud', pathname: '/' } });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
// Nothing runs effects without a browser
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: (effect: () => void) => effects.push(effect),
}));
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('@homebase-id/common-app', async (original) => ({
  ...(await original<object>()),
  useSiteData: () => answer,
  useDotYouClientContext: () => ({ isAuthenticated: () => isSignedIn, isOwner: () => false }),
}));
vi.mock('../../hooks/auth/useVerifyToken', () => ({ useVerifyToken: () => token }));

const page = (address: string, text: string, more: object[] = []) => ({
  address,
  title: address,
  blocks: [{ kind: 'heading', text }, ...more],
});
const link = (to: string) => ({ kind: 'button', label: to, link: `/${to}` });
const SITE = {
  home: 'start',
  pages: [
    page('services', 'My services', [link('start'), link('about')]),
    page('start', 'My start', [link('services')]),
    page('about', 'My about'),
  ],
};
const settings = (more: object) => ({
  data: { owner: {}, home: { templateSettings: { themeId: '222', ...more } } },
  isFetched: true,
});

const at = async (path: string, key = 'default') => {
  const [address, search] = path.split(/(?=\?)/);
  const { prelude } = await prerenderToNodeStream(
    <MemoryRouter initialEntries={[{ pathname: address, search, key }]}>
      <Suspense>
        <Routes>
          <Route element={<OwnPageOr />}>
            <Route index element={<p>today’s home</p>} />
            <Route path="about" element={<p>today’s about</p>} />
            <Route path="posts" element={<p>today’s posts</p>} />
          </Route>
          <Route path="posts/:channel" element={<p>a channel</p>} />
          <Route element={<OwnPageOr loading={null} />}>
            <Route path="*" element={<p>not found</p>} />
          </Route>
        </Routes>
      </Suspense>
    </MemoryRouter>
  );
  let html = '';
  for await (const chunk of prelude) html += chunk;
  return html.replace(/<!--.*?-->/g, '');
};

it('draws the active site at its addresses, and today’s pages where it has none', async () => {
  answer = settings({ site: SITE });
  for (const address of ['/', '/start', '/start/']) expect(await at(address)).toContain('My start');
  expect(await at('/services')).toContain('My services');
  expect(await at('/Services')).toContain('My services');
  expect(await at('/about')).toContain('My about');
  expect(await at('/posts')).toBe('<p>today’s posts</p>');
  expect(await at('/posts/mountains')).toBe('<p>a channel</p>');
  expect(await at('/services/more')).toBe('<p>not found</p>');
  expect(await at('/nowhere')).toBe('<p>not found</p>');
});

it('links its pages to each other at those addresses', async () => {
  const links = [...(await at('/services')).matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
  expect(links).toEqual(['/', '/about']);
});

it('is today’s homepage without an active site, or with one that is no site', async () => {
  const noPage = {
    top: SITE.pages[0].blocks,
    pages: [page('owner', 'Taken'), page('Not One', 'x')],
  };
  for (const site of [undefined, null, '', 'text', 0, {}, { pages: [] }, noPage]) {
    answer = settings({ site });
    expect(await at('/')).toBe('<p>today’s home</p>');
    expect(await at('/about')).toBe('<p>today’s about</p>');
    expect(await at('/services')).toBe('<p>not found</p>');
  }
});

it('waits to say that a page isn’t there until it knows', async () => {
  answer = { isFetched: false };
  expect(await at('/services')).toBe('');
  expect(await at('/')).toBe('<p>today’s home</p>');
  answer = { isFetched: true };
  expect(await at('/services')).toBe('<p>not found</p>');
});

const FREE = settings({ site: { kind: 'page', fileId: 'x' }, siteId: 'y' });
it('leaves a free page to the server, and shows today’s pages everywhere else', async () => {
  answer = { ...FREE, dataUpdatedAt: Infinity };
  // By a link in the app: nothing, until the server's page is there
  expect(await at('/', 'k1')).toBe('');
  // Loaded there, so the server had no page to send
  expect(await at('/')).toBe('<p>today’s home</p>');
  for (const key of ['default', 'k1']) {
    expect(await at('/about', key)).toBe('<p>today’s about</p>');
    expect(await at('/posts/mountains', key)).toBe('<p>a channel</p>');
    expect(await at('/services', key)).toBe('<p>not found</p>');
  }
});

it('asks again when the server has no page, and the settings that name one are from before', async () => {
  answer = { ...FREE, dataUpdatedAt: 0 };
  expect(await at('/')).toBe('');
  // Everywhere else they are as good as ever
  expect(await at('/about')).toBe('<p>today’s about</p>');
});

it('signs a visitor in at /, and then goes to the free page', async () => {
  const signIn = async () => {
    effects = [];
    replace.mockClear();
    vi.stubGlobal('window', { location: { replace } });
    const html = await at('/?youauth-logon=sam.example');
    effects.forEach((effect) => effect());
    return [html, replace.mock.calls.length];
  };
  for (const dataUpdatedAt of [0, Infinity]) {
    answer = { ...FREE, dataUpdatedAt };
    isSignedIn = false;
    expect(await signIn()).toEqual(['<p>today’s home</p>', 0]);

    isSignedIn = true;
    // Nothing yet: the server has to say that the session isn't over
    for (token of [
      { isStale: true },
      { data: true, isStale: true },
      { data: false, isStale: false },
    ])
      expect(await signIn()).toEqual(['', 0]);
    token = { data: true, isStale: false };
    expect(await signIn()).toEqual(['', 1]);
    token = { isStale: true, isError: true };
    expect(await signIn()).toEqual(['<p>today’s home</p>', 0]);
  }
  isSignedIn = false;
});
