import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type FC, Suspense } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import templatesRaw from '../../public/homepage-templates/templates.json?raw';
import fixtureRaw from './__fixtures__/page-texts.json?raw';

// odin-core has the same fixture, and a test that writes the texts in it from the same data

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
    matchMedia: () => ({ matches: false }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  vi.stubGlobal('window', { ...window, self: window, top: window });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
// In a portal, which needs a browser
vi.mock('../components/Dialog/LoginDialog/LoginDialog', () => ({ default: () => null }));
vi.mock('../components/ui/Layout/Header/Header', () => ({ SiteNav: () => null }));
vi.mock('@2002bishwajeet/live-blocks', () => ({ LiveBlock: () => null }));
// Waits for a hash in an effect
vi.mock('../../../../common/common-app/src/richText/article/ArticleDoc', async () => {
  const { ArticleDocRenderer } = await vi.importActual<{ ArticleDocRenderer: FC<{ doc: object }> }>(
    '../../../../common/common-app/src/richText/article/ArticleDocRenderer'
  );
  return {
    default: ({ article, ...props }: { article: { bodyDoc: { doc: object } } }) => (
      <ArticleDocRenderer doc={article.bodyDoc.doc} {...props} />
    ),
  };
});
vi.mock('@tanstack/react-virtual', () => import('../testing/windowVirtualizer'));
// No effect runs here, so what they would ask for is kept for the test to do
const loadsOn: (() => Promise<unknown>)[] = [];
vi.mock('../hooks/posts/useLoadOn', () => ({
  useLoadOn: (isShort: boolean, _data: unknown, _is: boolean, loadMore: () => Promise<unknown>) => {
    if (isShort) loadsOn.push(loadMore);
  },
}));

type Site = { home: string; pages: { address: string }[] };
type Post = {
  fileId: string;
  userDate: number;
  content: { id?: string; slug?: string; type?: string };
  payloads?: Record<string, { slug?: string }>;
  /** Payloads that aren't read, such as a video */
  files?: { key: string; contentType: string }[];
};
type Page = {
  name: string;
  path: string;
  text: string[];
  template?: string;
  settings?: object;
  post?: Post;
  /** How many posts of each channel the page's data has, by the channel's alias */
  first?: { posts?: Record<string, number>; channelPosts?: Record<string, number> };
};
type Channel = {
  alias: string;
  definition: object;
  posts: Post[];
};
const TEMPLATES: { id: string; site: Site }[] = JSON.parse(templatesRaw);
const FIXTURE: {
  templates: Record<string, Site>;
  /** One of our own, with a page for each kind of list */
  sites: Record<string, Site>;
  siteData: Record<string, object[]>;
  channels: Channel[];
  connections: string[];
  following: string[];
  pages: Page[];
} = JSON.parse(fixtureRaw);

const settingsOf = (page: Page) =>
  page.template
    ? { themeId: '222', site: FIXTURE.templates[page.template] ?? FIXTURE.sites[page.template] }
    : page.settings;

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
const definitionOf = ({ alias, definition }: Channel) => file(103, definition, { uniqueId: alias });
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
  ...FIXTURE.channels.map((channel) => ({
    name: channel.alias,
    files: [{ header: definitionOf(channel), payloads: [] }],
  })),
];

const headerOf = ({ fileId, userDate, content, payloads = {}, files = [] }: Post) => {
  const header = file(101, content, { userDate });
  const payloadsOfPost = [...Object.keys(payloads).map((key) => ({ key })), ...files];
  return {
    ...header,
    fileId,
    fileMetadata: { ...header.fileMetadata, payloads: payloadsOfPost },
  };
};
const channelOf = (alias: string) =>
  FIXTURE.channels.find((channel) => channel.alias.replace(/-/g, '') === alias.replace(/-/g, ''));
const postsOf = (alias: string, type?: string) =>
  channelOf(alias)
    ?.posts.filter(({ content }) => !type || content.type === type)
    .map(headerOf) ?? [];
const isOpened = (page: Page, { content, payloads }: Post) =>
  page.path.split('/')[3] === (payloads?.dflt_key?.slug ?? content.slug);
const answer = (page: Page, url: string, body: string): unknown => {
  const posts = [
    ...FIXTURE.channels.flatMap(({ posts }) => posts),
    ...(page.post ? [page.post] : []),
  ];
  const payload = /\/files\/([^/]*)\/payload\/(\w*)/.exec(url);
  if (payload) return posts.find(({ fileId }) => fileId === payload[1])?.payloads?.[payload[2]];
  if (url.includes('/files/by-uid/')) return headerOf(posts.find((post) => isOpened(page, post))!);
  if (url.includes('/cdn/sitedata.json')) return siteDataOf(page);
  if (url.includes('/drives?'))
    return { results: FIXTURE.channels.map(({ alias }) => ({ targetDrive: { alias, type: '' } })) };
  if (url.includes('/cacheable/qbc')) {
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
  if (drive) {
    const { fileType, dataType } = JSON.parse(body).queryParams;
    const channel = fileType?.includes(103) && channelOf(drive);
    const after = Number(/"cursorState":"after (\d+)"/.exec(body)?.[1] ?? 0);
    return {
      includeMetadataHeader: true,
      searchResults: channel
        ? [definitionOf(channel)]
        : postsOf(drive, dataType?.length ? 'Article' : undefined).slice(after),
    };
  }
  if (url.includes('/connected'))
    return { results: FIXTURE.connections.map((odinId) => ({ odinId })) };
  if (url.includes('/identities-i-follow'))
    return { results: FIXTURE.following.map((odinId) => ({ odinId })) };
  throw new Error(`Not in the fixture: ${url}`);
};

const { DotYouClientProvider, seedPageData } = await import('@homebase-id/common-app');
const { ApiType, DotYouClient } = await import('@homebase-id/js-lib/core');
const { OwnPageOr } = await import('../templates/ActiveSite/OwnPageOr');
const { default: Home } = await import('../templates/Home/Home');
const { default: PostOverview } = await import('../templates/Posts/Overview/PostOverview');
const { default: PostDetail } = await import('../templates/Posts/Detail/PostDetail');
const { default: PostImageDetail } = await import('../templates/Posts/Detail/PostImageDetail');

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

const htmlOf = async (page: Page, queryClient: QueryClient) => {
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
              <Route path="posts/:channelKey" element={<PostOverview />} />
              <Route path="posts/:channelKey/:postKey" element={<PostDetail />} />
              <Route
                path="posts/:channelKey/:postKey/:attachmentKey"
                element={<PostImageDetail />}
              />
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
  return html;
};

// A host of its own, as the app keeps what it read of one
let hosts = 0;
const newVisit = () => {
  window.location.hostname = `${hosts++}.sam.example`;
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
};

/** As the app draws a page that came without data: it asks for what it needs */
const drawAsking = async (page: Page) => {
  const queryClient = newVisit();
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    return Response.json(answer(page, request.url, await request.text()));
  });
  for (let round = 0; ; round++) {
    const html = await htmlOf(page, queryClient);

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

/** The first posts of a channel, with more to go on with when there are */
const answerOf = (alias: string, count: number, type?: string) => {
  const posts = postsOf(alias, type);
  return {
    name: alias.replace(/-/g, ''),
    includeMetadataHeader: true,
    queryTime: 1,
    searchResults: posts.slice(0, count),
    cursorState: `after ${count}`,
    hasMoreRows: count < posts.length,
  };
};
const fileOf = (header: ReturnType<typeof headerOf>, payloads: object = {}) => ({
  header,
  payloads,
});
/** As the server sends it with the page (odin-core PageAnswers.cs) */
const dataOf = (page: Page) => {
  const collection = (counts?: Record<string, number>) =>
    counts && {
      results: Object.entries(counts).map(([alias, count]) => answerOf(alias, count)),
    };
  const [, , channelKey, postKey, pictureKey] = page.path.split('/');
  const channel = FIXTURE.channels.find(
    ({ definition }) => (definition as { slug: string }).slug === channelKey
  );
  const post = postKey && (page.post ?? channel?.posts.find((post) => isOpened(page, post)));
  return {
    siteData: siteDataOf(page),
    isSignedOut: true,
    posts: collection(page.first?.posts),
    channelPosts: collection(
      page.first?.channelPosts ?? (channel && !post ? { [channel.alias]: 10 } : undefined)
    ),
    channel: channel && fileOf(definitionOf(channel) as never),
    post: post ? fileOf(headerOf(post), post.payloads) : undefined,
    latestArticles:
      channel && post && !pictureKey ? answerOf(channel.alias, 4, 'Article') : undefined,
    connections: { results: FIXTURE.connections.map((odinId) => ({ odinId })), cursor: null },
    following: { results: FIXTURE.following.map((odinId) => ({ odinId })), cursor: '' },
  };
};

// Pictures stay requests of their own, and other identities are asked for their names and photos
const NOT_COUNTED = ['image', 'raw-image', 'external-profile'];

/** What a browser runs once the page is drawn: what is used, and isn't there or isn't new */
const toAsk = (queryClient: QueryClient, visited: Set<string>) => {
  const toRun = queryClient
    .getQueryCache()
    .getAll()
    .filter(({ queryHash, queryKey, options }) => {
      const { queryFn, enabled } = options as { queryFn?: unknown; enabled?: boolean };
      return (
        !visited.has(queryHash) &&
        !!queryFn &&
        enabled !== false &&
        !NOT_COUNTED.includes(queryKey[0] as string)
      );
    })
    .filter((query) => {
      const { staleTime = 0 } = query.options as {
        staleTime?: number | ((q: typeof query) => number);
      };
      return query.isStaleByTime(typeof staleTime === 'function' ? staleTime(query) : staleTime);
    });
  toRun.forEach(({ queryHash }) => visited.add(queryHash));
  return toRun;
};

/** As a browser draws the page it was sent with its data, and the addresses it asks for anything besides */
const drawWithData = async (page: Page) => {
  const queryClient = newVisit();
  const host = window.location.hostname;
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (input: string | Request) => {
    const { url } = new Request(input);
    // A visit before this one may still ask for something
    if (new URL(url).hostname === host) asked.push(url);
    throw new Error('offline');
  });
  await seedPageData(
    queryClient,
    new DotYouClient({ hostIdentity: host, api: ApiType.Guest }),
    JSON.parse(JSON.stringify(dataOf(page))),
    page.path
  );

  loadsOn.length = 0;
  const html = await htmlOf(page, queryClient);
  const isShort = loadsOn.length > 0;
  const visited = new Set<string>();
  for (;;) {
    const toRun = toAsk(queryClient, visited);
    if (!toRun.length) return { html, asked, isShort };
    await Promise.all(toRun.map((query) => query.fetch().catch(() => undefined)));
    await htmlOf(page, queryClient);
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

const expectTextIn = (html: string, page: Page) => {
  const labels = [...html.matchAll(/ aria-label="([^"]*)"/g)].map(([, label]) => label);
  // Without a space between two elements, as a mark in a sentence is one too
  const drawn = plain(
    [...labels, html.replace(/<!--.*?-->|<(style|script).*?<\/\1>|<[^>]*>/g, '')].join(' ')
  ).replace(/ /g, '');
  // Each has the date in its own way
  const text = page.text.join('\n').replace(/<time.*?<\/time>/g, '');

  const missing = text
    .replace(/<\/?(strong|em)>/g, '')
    .split(/<[^>]*>/)
    .map(plain)
    .filter((words) => words && !drawn.includes(words.replace(/ /g, '')));
  expect(missing).toEqual([]);

  const hrefs = linksIn(html);
  expect(linksIn(text).filter((href) => !hrefs.includes(href))).toEqual([]);
};

describe.each(FIXTURE.pages)('$name', (page) => {
  it('asks for nothing, and has all of the server’s text, from the data the page came with', async () => {
    const { html, asked, isShort } = await drawWithData(page);
    expect(asked).toEqual([]);
    // Nor does a list want more than it came with
    expect(isShort).toBe(false);
    // Another identity's media is asked for as soon as it is on the screen, and refused
    expect(html.match(/data-odinid="[^"]*"/g) ?? []).toEqual([]);
    expectTextIn(html, page);
  });

  it('asks for what it needs, and has all of the server’s text, without it', async () => {
    expectTextIn(await drawAsking(page), page);
  });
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

/** Whether more comes as the visitor goes on, so that another way there can have more of it already */
const goesOn = (page: Page) => {
  const isStream = (part: unknown): boolean =>
    !!part &&
    typeof part === 'object' &&
    ((part as { kind?: string }).kind === 'posts'
      ? (part as { look?: string }).look !== 'cards'
      : Object.values(part).some(isStream));
  const site = (settingsOf(page) as { site?: Site }).site;
  if (!site || /^\/posts\/[^/]*$/.test(page.path)) return true;
  return isStream(site.pages.find(({ address }) => address === (page.path.slice(1) || site.home)));
};
/** What there is to read on a page, with where its links go */
const partsOf = (html: string) =>
  // Each visit has a host of its own
  [...html.replace(/\d+\.(sam\.example)/g, '$1').matchAll(/<a[^>]* href="[^"]*"|>[^<]+/g)]
    .map(([part]) => plain(part.replace(/^>|^<a.* href=/, '')))
    .filter((part) => part && !/^(Loading\.\.\.|No more posts)$/.test(part));
const NOTHING = 'Nothing has been posted yet';

/** Opens the first page by its address and goes to the next by a click, until each has all that it asks for */
const walk = async (...pages: Page[]) => {
  let at = pages[0];
  const queryClient = newVisit();
  const host = window.location.hostname;
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    return Response.json(answer(at, request.url, await request.text()));
  });
  await seedPageData(
    queryClient,
    new DotYouClient({ hostIdentity: host, api: ApiType.Guest }),
    JSON.parse(JSON.stringify(dataOf(pages[0]))),
    pages[0].path
  );
  let html = '';
  for (const page of pages) {
    at = page;
    const visited = new Set<string>();
    for (let round = 0; ; round++) {
      if (round > 20) throw new Error(`${page.name} goes on asking`);
      loadsOn.length = 0;
      html = await htmlOf(page, queryClient);
      const asked = toAsk(queryClient, visited);
      const loads = asked.length ? [] : [...loadsOn];
      if (!asked.length && !loads.length) break;
      await Promise.all([...asked.map((query) => query.fetch()), ...loads.map((load) => load())]);
    }
  }
  return { parts: partsOf(html), isAll: html.includes('No more posts') };
};

// Each site's own pages, and those of its channels and posts
const pagesOfSites = new Map<string, Page[]>();
FIXTURE.pages
  .filter((page) => !page.post && !page.path.startsWith('/posts/'))
  .forEach((page) => {
    const site = JSON.stringify(settingsOf(page));
    pagesOfSites.set(site, [...(pagesOfSites.get(site) ?? []), page]);
  });
const SITES = [...pagesOfSites.values()].map((pages) => {
  const { template, settings } = pages[0];
  const more = ['/posts/mountains', '/posts/kitchen', '/posts/kitchen/bread'].map((path) => ({
    ...{ name: path, path, text: [], template, settings },
  }));
  return { name: pages[0].name.split(': ')[0], pages: [...pages, ...more] as Page[] };
});

describe.each(SITES)('a walk through $name', ({ pages }) => {
  it.each(pages)('to $path draws what its address does, from every other page', async (to) => {
    const own = (await walk(to)).parts;
    for (const from of pages.filter((page) => page !== to)) {
      const { parts, isAll } = await walk(from, to);
      const said = `from ${from.path}`;
      if (!goesOn(to)) expect(parts, said).toEqual(own);
      expect(parts.includes(NOTHING), said).toBe(own.includes(NOTHING));
      const missing = own.filter((part) => !parts.includes(part));
      // A channel's page shows the few that a row had, and more as the visitor scrolls
      const isChannel = /^\/posts\/[^/]*$/.test(to.path);
      if (!isChannel || isAll) expect(missing, said).toEqual([]);
      else expect(parts.length, said).toBeGreaterThan(own.length / 4);
    }
  });
});
