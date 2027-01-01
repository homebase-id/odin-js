import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Suspense } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import templatesRaw from '../../public/homepage-templates/templates.json?raw';
import fixtureRaw from './__fixtures__/page-texts.json?raw';

// The same file as odin-core's, where a test writes the texts from the same data: what the server sends of a page before
// the app has drawn it. Everything in it has to be on the drawn page too, for a visitor and for a search engine.

vi.hoisted(() => {
  const location = {
    origin: 'https://sam.example',
    hostname: 'sam.example',
    host: 'sam.example',
    pathname: '/',
    search: '',
  };
  const window = {
    btoa,
    atob,
    location,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  vi.stubGlobal('window', { ...window, self: window, top: window });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
// In a portal, which needs a browser
vi.mock('../components/Dialog/LoginDialog/LoginDialog', () => ({ default: () => null }));
// Draws what is on the screen, and there is none
vi.mock('@tanstack/react-virtual', async (original) => ({
  ...(await original<object>()),
  useWindowVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      [...Array(count).keys()].map((index) => ({ index, key: index, start: 0 })),
    getTotalSize: () => 0,
    measureElement: undefined,
    options: { scrollMargin: 0 },
  }),
}));

type Site = { home: string; pages: { address: string }[] };
type Page = { name: string; path: string; text: string[]; template?: string; settings?: object };
type Channel = {
  alias: string;
  definition: object;
  posts: { fileId: string; userDate: number; content: object }[];
};
const TEMPLATES: { id: string; site: Site }[] = JSON.parse(templatesRaw);
const FIXTURE: {
  templates: Record<string, Site>;
  siteData: Record<string, object[]>;
  channels: Channel[];
  connections: string[];
  following: string[];
  pages: Page[];
} = JSON.parse(fixtureRaw);

const settingsOf = (page: Page) =>
  page.template ? { themeId: '222', site: FIXTURE.templates[page.template] } : page.settings;

const THEME = '8f7eb1c32fc72c0abf0cee09be588f26';
const file = (fileType: number, content: object, more: object = {}) => ({
  fileId: 'f',
  fileState: 'active',
  fileMetadata: {
    created: 1,
    updated: 1,
    isEncrypted: false,
    payloads: [],
    appData: { fileType, content: JSON.stringify(content), ...more },
  },
  serverMetadata: { accessControlList: { requiredSecurityGroup: 'anonymous' } },
});
const siteDataOf = (page: Page) => [
  ...Object.entries({ ...FIXTURE.siteData, theme: [{ data: settingsOf(page) }] }).map(
    ([name, attributes]) => ({
      name,
      files: attributes.map((attribute, index) => ({
        header: file(77, {
          id: `${name}${index}`,
          type: name === 'theme' ? THEME : name,
          ...attribute,
        }),
        payloads: [],
      })),
    })
  ),
  ...FIXTURE.channels.map(({ alias, definition }) => ({
    name: alias,
    files: [{ header: file(103, definition, { uniqueId: alias }), payloads: [] }],
  })),
];

// None for the drive of the profile, which the app asks too, a moment after it read what is published
const postsOf = (alias: string) =>
  FIXTURE.channels
    .find((channel) => channel.alias.replace(/-/g, '') === alias.replace(/-/g, ''))
    ?.posts.map(({ fileId, userDate, content }) => ({
      ...file(101, content, { userDate }),
      fileId,
    })) ?? [];
const answer = (page: Page, url: string, body: string): unknown => {
  if (url.includes('/cdn/sitedata.json')) return siteDataOf(page);
  if (url.includes('/cacheable/qbc')) {
    // In the address as [0].name, [1].name…, or in the body when there are many
    const names = [...new URL(url).searchParams].flatMap(([key, value]) =>
      key.endsWith('.name') ? [value] : []
    );
    const sent = (JSON.parse(body || '{}') as { queries?: { name: string }[] }).queries;
    return {
      results: (sent?.map(({ name }) => name) ?? names).map((name) => ({
        name,
        includeMetadataHeader: true,
        searchResults: postsOf(name),
      })),
    };
  }
  const drive = /\/drives\/([^/]*)\/files\/query-batch/.exec(url)?.[1];
  if (drive) return { includeMetadataHeader: true, searchResults: postsOf(drive) };
  if (url.includes('/connected'))
    return { results: FIXTURE.connections.map((odinId) => ({ odinId })) };
  if (url.includes('/identities-i-follow'))
    return { results: FIXTURE.following.map((odinId) => ({ odinId })) };
  throw new Error(`Not in the fixture: ${url}`);
};

const { DotYouClientProvider } = await import('@homebase-id/common-app');
const { OwnPageOr } = await import('../templates/ActiveSite/OwnPageOr');
const { default: Home } = await import('../templates/Home/Home');

// What the texts are made of
const TEXT_QUERIES = [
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

const draw = async (page: Page) => {
  // A host of its own, as the app keeps what it read of one
  window.location.hostname = `${FIXTURE.pages.indexOf(page)}.sam.example`;
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    return Response.json(answer(page, request.url, await request.text()));
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (let round = 0; ; round++) {
    const { prelude } = await prerenderToNodeStream(
      <QueryClientProvider client={queryClient}>
        <DotYouClientProvider>
          <MemoryRouter initialEntries={[page.path]}>
            <Suspense>
              <Routes>
                <Route element={<OwnPageOr />}>
                  {['/', '/about', '/links', '/posts', '/connections'].map((path) => (
                    <Route key={path} path={path} element={<Home />} />
                  ))}
                </Route>
                <Route element={<OwnPageOr loading={null} />}>
                  <Route path="*" element={<p>not found</p>} />
                </Route>
              </Routes>
            </Suspense>
          </MemoryRouter>
        </DotYouClientProvider>
      </QueryClientProvider>
    );
    let html = '';
    for await (const chunk of prelude) html += chunk;

    // What the page asked for, as a browser would fetch it
    const asked = queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.state.status === 'pending')
      .filter((query) => TEXT_QUERIES.includes(query.queryKey[0] as string))
      .filter((query) => (query.options as { enabled?: boolean }).enabled !== false);
    if (!asked.length) return html;
    if (round > 10) throw new Error(`Still asked for: ${asked.map((q) => q.queryHash)}`);
    // Posts are of the channels, which come first
    const first = asked.filter((query) => query.queryKey[0] !== 'posts');
    await Promise.all((first.length ? first : asked).map((query) => query.fetch()));
  }
};

const plain = (text: string) =>
  text
    .replace(/&#x?([\da-f]+);/gi, (entity, code) =>
      String.fromCodePoint(parseInt(code, entity[2] === 'x' ? 16 : 10))
    )
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const linksIn = (html: string) =>
  [...html.matchAll(/<a[^>]* href="([^"]*)"/g)].map(([, href]) =>
    plain(href).replace(/(.)\/$/, '$1')
  );

it.each(FIXTURE.pages)('$name: all of the server’s text is on the page', async (page) => {
  const html = await draw(page);
  const labels = [...html.matchAll(/ aria-label="([^"]*)"/g)].map(([, label]) => label);
  // Without a space between two elements, as a mark in a sentence is one too
  const drawn = plain(
    [...labels, html.replace(/<!--.*?-->|<(style|script).*?<\/\1>|<[^>]*>/g, '')].join(' ')
  ).replace(/ /g, '');
  const text = page.text.join('\n');

  const missing = text
    .replace(/<\/?(strong|em)>/g, '')
    .split(/<[^>]*>/)
    .map(plain)
    .filter((words) => words && !drawn.includes(words.replace(/ /g, '')));
  expect(missing).toEqual([]);

  const hrefs = linksIn(html);
  expect(linksIn(text).filter((href) => !hrefs.includes(href))).toEqual([]);
});

it('has every template as it is now, and each of its pages', () => {
  expect(FIXTURE.templates).toEqual(
    Object.fromEntries(TEMPLATES.map(({ id, site }) => [id, site]))
  );
  for (const { id, site } of TEMPLATES)
    expect(FIXTURE.pages.filter(({ template }) => template === id).map(({ path }) => path)).toEqual(
      site.pages.map(({ address }) => (address === site.home ? '/' : `/${address}`))
    );
});
