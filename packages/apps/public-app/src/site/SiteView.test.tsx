import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SiteView } from './SiteView';
import { NAMES, readSite } from './siteFormat';

// As a list gets them: file headers, no payload loaded
let posts: unknown[] = [];
const channel = (name: string) => ({
  fileId: name,
  fileMetadata: { appData: { uniqueId: `id-${name}`, content: { name, slug: name } } },
});
let channels: unknown[] | undefined = [channel('main')];
const queries = vi.fn();
const stream = vi.fn();
const post = (content: object) => ({
  fileId: JSON.stringify(content),
  fileMetadata: { created: 1767000000000, updated: 1, appData: { content }, payloads: [] },
});

vi.hoisted(() => {
  vi.stubGlobal('window', {
    btoa,
    location: {
      origin: 'https://frodo.dotyou.cloud',
      hostname: 'frodo.dotyou.cloud',
      pathname: '/',
      search: '',
    },
  });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
let leadText: unknown;
let owner = {};
let biography: unknown;
let connected: string[] = [];

// Registers itself with the browser when it is imported
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('@homebase-id/common-app', async (original) => ({
  ...(await original<object>()),
  flattenInfinteData: () => posts,
  Image: ({ className }: { className?: string }) => <i data-owned-picture className={className} />,
  OwnerName: () => <>Frodo</>,
  useSiteData: () => ({ data: { owner, home: { templateSettings: { leadText } } } }),
  useBiography: () => ({ data: biography }),
  useSocials: () => ({ data: [] }),
  useLinks: () => ({ data: [] }),
  useChannels: () => ({ data: channels }),
  usePostsInfinite: (query: object) => {
    queries(query);
    return { data: posts.length ? { pages: [{ results: posts }] } : undefined, isFetched: true };
  },
  useActiveConnections: () => ({
    fetch: {
      data: { pages: [{ results: connected.map((odinId) => ({ odinId })) }] },
      isFetched: true,
    },
  }),
  useFollowingInfinite: () => ({ fetch: { data: { pages: [{ results: [] }] }, isFetched: true } }),
  IdentityTeaser: ({ odinId }: { odinId: string }) => <b>{odinId}</b>,
  SubtleMessage: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  useDotYouClientContext: () => ({ isOwner: () => false, isAuthenticated: () => false }),
}));
vi.mock('../templates/Home/Common/Posts/VerticalPosts', () => ({
  MainVerticalPosts: (props: object) => {
    stream(props);
    return null;
  },
}));
vi.mock('../components/ConnectionActions/FollowLink/FollowLink', () => ({
  useFollowLink: () => ({ href: 'https://example.com/follow' }),
}));

const Wrap = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>{children}</MemoryRouter>
  </QueryClientProvider>
);
const draw = (blocks: unknown[], extra: object = {}) =>
  renderToStaticMarkup(
    <Wrap>
      <SiteView
        site={readSite({
          pages: [
            { address: 'home', title: 'Home', blocks },
            { address: 'services', title: 'Services', blocks: [] },
          ],
          ...extra,
        })}
        hrefOf={(address) => `/at/${address}`}
      />
    </Wrap>
  );

describe('written text', () => {
  it.each([
    '<script>alert(1)</script>',
    'Plain with <img src=x onerror="alert(1)"> in it',
    '**bold** <img src=x onerror="alert(1)">',
    '<iframe src="https://example.com"></iframe>\n\n**x**',
  ])('shows HTML as text: %j', (markdown) => {
    const html = draw([
      { kind: 'text', markdown },
      { kind: 'heading', text: markdown },
    ]);
    expect(html).not.toMatch(/<(script|img|iframe)/i);
    expect(html).toContain('&lt;');
  });

  it('makes a link of an address the format allows and leaves the rest as text', () => {
    const html = draw([
      {
        kind: 'text',
        markdown:
          '**x** [ours](/services) [out](https://example.com) [no](javascript:alert(1)) [gone](/owner) [host](//evil.example)',
      },
    ]);
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/at/services', 'https://example.com']);
    // Of the others only the words stay
    const words = html.replace(/<[^>]*>/g, '');
    expect(words).toContain('gone');
    expect(words).not.toMatch(/\[|javascript|\/owner|evil/);
  });

  it('takes no closing sign into an address', () => {
    const markdown =
      '(https://a.example/x) "https://b.example", see [https://c.example/(1)] and «https://d.example/a_(b)».';
    const html = draw([{ kind: 'text', markdown }]);
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([
      'https://a.example/x',
      'https://b.example',
      'https://c.example/(1)',
      'https://d.example/a_(b)',
    ]);
    expect(html.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"')).toContain(markdown);
  });

  it('links an identity or address in a sentence without its punctuation', () => {
    const html = draw([
      {
        kind: 'text',
        markdown:
          'Ask @sam.example. Or @merry.example, see https://example.com/a, then\n@pippin.example!',
      },
    ]);
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([
      'https://sam.example',
      'https://merry.example',
      'https://example.com/a',
      'https://pippin.example',
    ]);
    const words = html.replace(/<[^>]*>/g, '');
    expect(words).toContain(
      'Ask @sam.example. Or @merry.example, see https://example.com/a, then\n@pippin.example!'
    );
  });

  it('keeps the words of a text that is nested too deep', () => {
    const quote = `${'>'.repeat(60)} far **in** there`;
    expect(draw([{ kind: 'text', markdown: quote }]).replace(/<[^>]*>/g, '')).toMatch(
      /far\s+in\s+there/
    );
  });

  it('never fetches a picture from outside', () => {
    const html = draw([
      { kind: 'text', markdown: '**x** ![cat](https://example.com/cat.png)' },
      { kind: 'picture', picture: 'https://example.com/cat.png' },
    ]);
    expect(html).not.toMatch(/src=|url\(/);
  });

  it('puts a heading in a text below the page’s own', () => {
    const html = draw([
      { kind: 'heading', level: 'title', text: 'Page' },
      { kind: 'text', markdown: '# In the text' },
    ]);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h2[^>]*>.*In the text/);
  });
});

describe('the owner’s own text', () => {
  const paragraph = (...children: unknown[]) => [{ type: 'paragraph', children }];
  const link = (url: string) => ({ type: 'a', url, children: [{ text: url }] });

  it('opens a real address of the host, and a page of the site in the site', () => {
    const body = paragraph(link('/linked'), link('/services'), link('/posts/main'));
    biography = { bioData: { body }, experience: [{ id: '1', title: 'Baker', body }] };
    leadText = body;
    for (const block of [
      { kind: 'bio' },
      { kind: 'text', from: 'about' },
      { kind: 'experience', look: 'list' },
      { kind: 'experience', look: 'cards' },
    ])
      expect([...draw([block]).matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([
        '/linked',
        '/at/services',
        '/posts/main',
      ]);
    biography = leadText = undefined;
  });

  it('has its headings below the item they are in, in both looks', () => {
    const body = [{ type: 'h1', children: [{ text: 'What I did' }] }];
    biography = { experience: [{ id: '1', title: 'Baker', body }] };
    for (const look of ['list', 'cards']) {
      const html = draw([{ kind: 'name' }, { kind: 'experience', look }]);
      expect(html.match(/<h\d/g)).toEqual(['<h1', '<h2', '<h3']);
    }
    biography = undefined;
  });

  it('shows the link of an experience in both looks, and leaves out one that is no address', () => {
    const experience = (link: unknown) => ({
      experience: [{ id: '1', title: 'Baker', body: 'Bread', link }],
    });
    for (const look of ['list', 'cards']) {
      biography = experience('https://example.com/mill');
      expect(draw([{ kind: 'experience', look }])).toContain('href="https://example.com/mill"');
      biography = experience('example.com/mill');
      expect(draw([{ kind: 'experience', look }])).toContain('href="https://example.com/mill"');
      for (const bad of ['not an address', 'javascript:alert(1)', 'https://', '']) {
        biography = experience(bad);
        const html = draw([{ kind: 'experience', look }]);
        expect(html).toContain('Bread');
        expect(html).not.toContain('href=');
      }
    }
    biography = undefined;
  });
});

describe('nothing in a page makes it fail to draw', () => {
  const throws = { toString: null, valueOf: null };
  const nodes = [
    null,
    7,
    'words',
    [],
    { text: throws },
    { type: throws, children: 'no list' },
    { type: 'a', url: throws, children: [{ text: 'link' }] },
    { type: 'a', url: ['/services'] },
    { type: 'a' },
    { type: 'link', linkText: throws, linkTarget: throws },
    { type: 'mention', value: throws },
    { type: 'mention', value: { toString: 'x' } },
    { type: 'local_image', fileKey: throws },
    { type: 'h1', children: [{ type: 'h1', children: [null, { text: 'deep' }] }] },
    { type: 'constructor', children: [{ text: 'odd' }] },
  ];
  const deep = (depth: number): unknown =>
    depth ? [{ type: 'blockquote', children: deep(depth - 1) }] : [{ text: 'end' }];

  it.each([
    ['malformed nodes', nodes],
    ['nodes in nodes', deep(3000)],
    ['an object', { a: 1 }],
  ])('not %s in the owner’s text', (_, body) => {
    leadText = body;
    biography = { bioData: { body }, experience: [{ id: '1', title: 'Baker', body }] };
    expect(() =>
      draw([
        { kind: 'text', from: 'about' },
        { kind: 'bio' },
        { kind: 'experience' },
        { kind: 'experience', look: 'list' },
      ])
    ).not.toThrow();
    biography = leadText = undefined;
  });

  it.each([
    ...nodes,
    { kind: 'text', markdown: throws },
    { kind: 'text', richText: nodes },
    { kind: 'text', from: 'elsewhere' },
    { kind: 'text', markdown: '>'.repeat(20000) + ' far in' },
    { kind: 'text', markdown: '[a](http://[) **b** <http://%> @. @@ @a..b' },
    { kind: 'heading', text: throws, level: throws },
    { kind: throws },
    { kind: 'button', label: 'Go', link: 'https://[' },
    { kind: 'posts', include: throws, look: throws, limit: throws },
    { kind: 'box', blocks: throws, background: { picture: throws } },
  ])('not the block %#', (block) => {
    expect(() => draw([block, { kind: 'heading', text: 'Still here' }])).not.toThrow();
    expect(draw([block, { kind: 'heading', text: 'Still here' }])).toContain('Still here');
  });
});

describe('posts', () => {
  it.each(['cards', 'rows'])('are drawn as %s from the header, without the empty ones', (look) => {
    posts = [
      post({ type: 'Article', caption: 'A title', abstract: 'The first lines', slug: 'a' }),
      post({}),
      post({ type: 'Media', primaryMediaFile: { fileKey: 'k', type: 'image/jpeg' }, slug: 'b' }),
    ];
    const html = draw([{ kind: 'posts', look }, { kind: 'pictures' }]);
    posts = [];
    expect(html).toContain('The first lines');
    // Two cards, and the one picture
    expect(html.match(/<time/g)).toHaveLength(2);
    expect(html.match(/data-owned-picture/g)).toHaveLength(2);
  });
});

describe('channels', () => {
  it('as a list are a choice, so one channel is only drawn when the block asks for it', () => {
    const list = (extra?: object) => draw([{ kind: 'channels', look: 'list', ...extra }]);
    posts = [post({})];
    expect(list()).not.toContain('>main<');
    expect(list({ include: ['main'] })).toContain('>main<');
    expect(list({ limit: 1 })).toContain('>main<');
    channels = [channel('main'), channel('notes')];
    expect(list()).toMatch(/>main<.*>notes</);
    channels = [channel('main')];
    posts = [];
  });
});

describe('posts of one channel', () => {
  const ask = (block: object) => {
    queries.mockClear();
    stream.mockClear();
    draw([{ kind: 'posts', ...block }]);
  };
  it('are asked for on their own', () => {
    channels = [channel('main'), channel('notes')];
    ask({ look: 'cards', include: ['notes'] });
    expect(queries.mock.calls).toEqual([[{ channelId: 'id-notes', enabled: true }]]);
    ask({ look: 'list', include: ['notes'] });
    expect(stream.mock.calls[0][0]).toMatchObject({ channelId: 'id-notes' });
    ask({ look: 'cards', include: ['main', 'notes'] });
    expect(queries.mock.calls).toEqual([[{ channelId: undefined, enabled: true }]]);
    ask({ look: 'cards' });
    expect(queries.mock.calls).toEqual([[{ channelId: undefined, enabled: true }]]);
  });
  it('wait for the channels, instead of asking for all posts', () => {
    channels = undefined;
    ask({ look: 'cards', include: ['notes'] });
    expect(queries.mock.calls).toEqual([[{ channelId: undefined, enabled: false }]]);
    ask({ look: 'list', include: ['notes'] });
    expect(stream).not.toHaveBeenCalled();
    channels = [channel('main')];
  });
});

describe('a page', () => {
  it('draws what an owner without a banner, photo, posts or links has, and nothing empty', () => {
    const html = draw([
      { kind: 'box', width: 'full', background: { picture: 'banner' }, blocks: [{ kind: 'name' }] },
      { kind: 'photo' },
      { kind: 'posts', look: 'cards', title: 'News' },
      { kind: 'pictures', title: 'Pictures' },
      { kind: 'links', title: 'Links' },
    ]);
    expect(html).toContain('Frodo');
    expect(html).not.toMatch(/data-owned-picture|News|Pictures<|Links</);
  });

  it('has a picture for every icon the format names', () => {
    const html = draw(NAMES['icon.name'].map((name) => ({ kind: 'icon', name })));
    expect(html.match(/<svg/g)).toHaveLength(NAMES['icon.name'].length);
  });

  it('gives a box only the room it needs when its share is fit', () => {
    const row = (share?: string) =>
      draw([
        {
          kind: 'row',
          blocks: [
            { kind: 'status' },
            { kind: 'box', align: 'end', share, blocks: [{ kind: 'line' }] },
          ],
        },
      ]);
    expect(row('fit')).not.toContain('md:flex-1');
    expect(row()).toContain('md:flex-1');
  });

  // The class of the row's own blocks, in order
  const inRow = (html: string) => {
    const row = html.slice(html.search(/<div[^>]*(md|lg):flex-row/));
    let depth = 0;
    return [...row.matchAll(/<(\/?)div([^>]*)>/g)].flatMap(([, isEnd, attributes]) => {
      if (isEnd) depth -= 1;
      else depth += 1;
      return !isEnd && depth === 2 ? [attributes] : [];
    });
  };
  const text = { kind: 'text', markdown: 'Words' };

  it.each(['text', 'page'])('gives a box of %s width in a row its part, room and all', (width) => {
    const blocks = [
      { kind: 'box', width, share: 'narrow', blocks: [text] },
      { kind: 'picture', picture: 'sunset' },
    ];
    const [box, picture] = inRow(draw([{ kind: 'row', width: 'full', space: 'none', blocks }]));
    expect(box).toMatch(/--part-lg.*px-5.*lg:w-\(--part-lg\)/);
    expect(picture).toContain('lg:flex-1');
  });

  it('lets a row that is too narrow for its blocks go on in a next line', () => {
    for (const reverse of [false, true]) {
      const box = { kind: 'box', share: 'narrow', blocks: [text] };
      const html = draw([{ kind: 'row', reverse, blocks: [box, box, text] }]);
      expect(html).toContain('lg:flex-wrap');
      const [first, , last] = inRow(html);
      expect(first).toContain('--part-lg:max(min(7.5rem, 100%), ');
      expect(last).toContain('lg:min-w-[min(7.5rem,100%)]');
    }
  });

  it('starts at the start in details, whatever is around them', () => {
    const details = (align: string) => {
      const box = { kind: 'box', width: 'text', blocks: [text] };
      const blocks = [{ kind: 'details', title: 'More', blocks: [box] }];
      const html = draw([{ kind: 'box', align, blocks }]);
      return html.slice(html.indexOf('</summary>'));
    };
    expect(details('center')).toBe(details('start'));
    expect(details('center')).not.toContain('center');
  });

  it('gives the room of a photo or picture that is not there to the others', () => {
    const missing = [
      { kind: 'photo', size: 'large' },
      { kind: 'picture', picture: 'banner' },
      { kind: 'picture', picture: 'photo' },
    ];
    const rowOf = (...blocks: object[]) => draw([{ kind: 'row', blocks }]);
    const here = [{ kind: 'box', share: 'wide', blocks: [text] }, text];
    expect(rowOf(...missing, ...here)).toBe(rowOf(...here));
    owner = { profileImageFileId: 'photo', profileImageFileKey: 'key' };
    const withPhoto = rowOf(...missing, ...here);
    owner = {};
    expect(withPhoto).toContain('data-owned-picture');
    expect(inRow(withPhoto)).toHaveLength(4);
  });

  it('sets every colour a post reads on a coloured background', () => {
    const tokens = ['-lowest', '-low', '-high', '-highest'];
    for (const color of ['page', 'soft', 'primary', 'contrast']) {
      const html = draw([{ kind: 'box', background: { color }, blocks: [{ kind: 'line' }] }]);
      const box = html.slice(html.indexOf('<main'));
      tokens.forEach((token) => expect(box).toContain(`--color-surface-container${token}:`));
    }
  });

  it('gives a container in top less room than one on the page, also a full wide one', () => {
    const band = { kind: 'box', width: 'full', blocks: [{ kind: 'line' }] };
    expect(draw([], { top: [band] })).toContain('px-5 py-5');
    expect(draw([band])).toContain('px-5 py-10');
    expect(draw([], { top: [{ ...band, space: 'medium' }] })).toContain('px-5 py-10');
  });

  it('places the blocks of every container in its height', () => {
    for (const kind of ['box', 'row', 'grid'])
      for (const [place, look] of [
        ['top', 'justify-start'],
        [undefined, 'justify-center'],
        ['bottom', 'justify-end'],
      ])
        expect(
          draw([{ kind, height: 'large', place, blocks: [{ kind: 'line' }] }]).match(
            /class="[^"]*min-h-\[min\(calc[^"]*"/
          )?.[0]
        ).toContain(look);
  });

  it('turns a row round, also one of small blocks, and still lines it up at the start', () => {
    const row = (...kinds: string[]) =>
      draw([{ kind: 'row', reverse: true, blocks: kinds.map((kind) => ({ kind })) }]);
    expect(row('line', 'follow')).toContain('md:flex-row-reverse md:justify-end');
    expect(row('name', 'follow')).toMatch(/flex flex-row-reverse [^"]*justify-end/);
  });

  it('draws the title of a list only when the list has something', () => {
    const lists = [
      { kind: 'connections' },
      { kind: 'channels' },
      { kind: 'posts', look: 'list' },
      { kind: 'posts', look: 'rows' },
      { kind: 'posts', look: 'cards' },
    ].map((block, index) => ({ ...block, title: `Title ${index}` }));
    expect(draw(lists)).not.toContain('Title');
    connected = ['sam.dotyou.cloud'];
    posts = [post({ caption: 'A post' })];
    const html = draw(lists);
    lists.forEach(({ title }) => expect(html).toContain(title));
    connected = [];
    posts = [];
  });

  it('draws a block wherever it is put, as often as it is there', () => {
    const status = { kind: 'heading', text: 'Again' };
    const html = draw([
      status,
      { kind: 'row', blocks: [status, { kind: 'grid', blocks: [status] }] },
      { kind: 'details', title: 'More', blocks: [{ kind: 'box', blocks: [status] }] },
    ]);
    expect(html.match(/Again/g)).toHaveLength(4);
  });

  it('shares the top between pages, with the page shown marked in the menu', () => {
    const html = draw([], { top: [{ kind: 'menu', look: 'text' }] });
    expect(html).toMatch(/aria-current="page"[^>]*>Home</);
    expect(html).toContain('/at/services');
  });
});
