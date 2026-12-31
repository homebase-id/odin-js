import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SiteView } from './SiteView';
import { ICON_NAMES, readSite } from './siteFormat';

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

beforeAll(() => {
  vi.stubGlobal('window', { location: { origin: 'https://frodo.dotyou.cloud' } });
});

vi.mock('@homebase-id/common-app', async () => ({
  t: (text: string) => text,
  HOME_ROOT_PATH: '/',
  BLOG_POST_INFIITE_PAGE_SIZE: 30,
  flattenInfinteData: () => posts,
  // By path as a string: an import would pull common-app's sources into this project
  ...(await vi.importActual<object>(
    '../../../../common/common-app/src/helpers/markdownToRichText'
  )),
  ...(await vi.importActual<object>(
    '../../../../common/common-app/src/richText/renderer/RichTextRenderer'
  )),
  Image: ({ className }: { className?: string }) => <i data-owned-picture className={className} />,
  OwnerName: () => <>Frodo</>,
  useSiteData: () => ({ data: { owner: {}, home: {} } }),
  useBiography: () => ({ data: undefined }),
  useSocials: () => ({ data: [] }),
  useLinks: () => ({ data: [] }),
  useChannels: () => ({ data: channels }),
  usePostsInfinite: (query: object) => {
    queries(query);
    return { data: posts.length ? { pages: [{ results: posts }] } : undefined, isFetched: true };
  },
  SubtleMessage: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  useDotYouClientContext: () => ({ isOwner: () => false, isAuthenticated: () => false }),
}));
vi.mock('../../../../common/common-app/src/media/Image', () => ({ Image: () => null }));
vi.mock('../../../../common/common-app/src/ui/Buttons/ActionLink', () => ({
  ActionLink: () => null,
}));
vi.mock('../../../../common/common-app/src/socialFeed', () => ({ AuthorName: () => null }));
vi.mock('../templates/Home/Common/Posts/VerticalPosts', () => ({
  MainVerticalPosts: (props: object) => {
    stream(props);
    return null;
  },
}));
vi.mock('../templates/Home/Common/Connections/Connections', () => ({ default: () => null }));
vi.mock('../components/ConnectionActions/FollowLink/FollowLink', () => ({
  useFollowLink: () => ({ href: 'https://example.com/follow' }),
}));

const Wrap = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;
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
    const html = draw(ICON_NAMES.map((name) => ({ kind: 'icon', name })));
    expect(html.match(/<svg/g)).toHaveLength(ICON_NAMES.length);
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
    expect(row('fit')).toContain('md:w-auto md:max-w-[60%]');
    expect(row()).toContain('md:w-auto md:flex-1');
    expect(row()).not.toContain('max-w-[60%]');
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
