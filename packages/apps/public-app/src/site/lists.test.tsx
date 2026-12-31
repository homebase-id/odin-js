import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DotYouClientProvider } from '@homebase-id/common-app';
import { describe, expect, it, vi } from 'vitest';
import { SiteView } from './SiteView';
import { LISTS, readSite } from './siteFormat';

vi.hoisted(() => {
  vi.stubGlobal('window', {
    btoa,
    scrollY: 0,
    location: {
      origin: 'https://frodo.dotyou.cloud',
      hostname: 'frodo.dotyou.cloud',
      pathname: '/',
      search: '',
    },
  });
  vi.stubGlobal('document', { createElement: () => ({}) });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
// Registers itself with the browser when it is imported
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
// Every row, as if the screen had no end
vi.mock('@tanstack/react-virtual', () => ({
  useWindowVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => 0,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ key: index, index })),
    options: { scrollMargin: 0 },
  }),
}));

const channel = (name: string) => ({
  fileId: name,
  fileMetadata: { appData: { uniqueId: `id-${name}`, content: { name, slug: name } } },
});
const post = (channelName: string, caption?: string) => ({
  fileId: `${channelName} ${caption}`,
  fileMetadata: {
    created: 1767000000000,
    updated: 1,
    payloads: [],
    appData: {
      content: {
        id: `${caption}`,
        slug: `${caption}`,
        channelId: `id-${channelName}`,
        type: 'Media',
        caption,
        primaryMediaFile: { fileKey: 'pst_mdi0', fileId: 'x', type: 'image/jpeg' },
      },
    },
  },
});
const page = (results: unknown[]) => ({ pages: [{ results }], pageParams: [undefined] });

type Data = { channels?: string[]; posts?: ReturnType<typeof post>[]; has?: boolean };
/** A client that has fetched the profile, as in a browser; without data, one that is still at it */
const clientWith = (data?: Data) => {
  const client = new QueryClient();
  if (!data) return client;
  const { channels = [], posts = [], has = false } = data;
  const some = <T,>(item: T) => (has ? [item] : []);
  const set = (key: unknown[], value: unknown) => client.setQueryData(key, value);
  set(['channels'], channels.map(channel));
  set(['posts', '', '', false], page(posts));
  channels.forEach((name) =>
    set(
      ['posts', `id-${name}`, '', false],
      page(posts.filter((p) => p.fileMetadata.appData.content.channelId === `id-${name}`))
    )
  );
  set(['links', ''], some({ id: 'l', text: 'Prints', target: 'https://example.com', priority: 1 }));
  set(
    ['socials', ''],
    some({
      link: 'https://github.com/x',
      children: 'github',
      type: 'github',
      icon: () => null,
      priority: 1,
    })
  );
  set(['biography', ''], { experience: some({ id: 'e', title: 'Baker', body: 'Bread' }) });
  set(['active-connections', 30], page(some({ odinId: 'sam.dotyou.cloud' })));
  set(['following'], page([]));
  set(['site-data'], { owner: {}, home: {} });
  return client;
};

const draw = (client: QueryClient, ...blocks: object[]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <DotYouClientProvider>
        <MemoryRouter>
          <SiteView
            site={readSite({ pages: [{ address: 'home', blocks }] })}
            hrefOf={(address) => `/${address}`}
          />
        </MemoryRouter>
      </DotYouClientProvider>
    </QueryClientProvider>
  );
// What a visitor sees or hears of it
const words = (html: string) =>
  [...html.matchAll(/aria-label="([^"]*)"|>([^<]+)</g)].map((m) => m[1] ?? m[2]).join(' ');

const EVERY = Object.entries(LISTS).flatMap(([kind, { looks }]) =>
  Object.keys(looks).map((look) => ({ kind, look }))
);
const SAYS_SO = ['connections cards', 'posts list', 'posts rows'];
const ITEM: Record<string, string> = {
  experience: 'Baker',
  social: 'github',
  links: 'Prints',
  posts: 'High tide',
  channels: 'mountains',
  pictures: 'High tide',
  connections: 'sam.dotyou.cloud',
};

describe.each(EVERY)('$kind as $look', ({ kind, look }) => {
  const block = { kind, look };
  const titled = { ...block, title: 'My list' };

  it('says nothing about an empty profile while it is loading', () => {
    expect(words(draw(clientWith(), titled))).toBe('');
    expect(words(draw(clientWith(), block))).not.toMatch(/No |Nothing/);
  });

  it('is left out with its title when there is nothing, or says so without one', () => {
    for (const data of [{}, { channels: ['mountains', 'notes'] }]) {
      expect(words(draw(clientWith(data), titled))).toBe('');
      expect(words(draw(clientWith(data), block))).toMatch(
        SAYS_SO.includes(`${kind} ${look}`)
          ? /^(No connections|Nothing has been posted yet)$/
          : /^$/
      );
    }
  });

  it('draws one item, under its title', () => {
    const one = clientWith({
      channels: ['mountains', 'notes'],
      posts: [post('mountains', 'High tide')],
      has: true,
    });
    const isChoice = kind === 'channels' && look === 'list';
    expect(words(draw(one, { ...titled, ...(isChoice && { include: ['mountains'] }) }))).toMatch(
      new RegExp(`My list.*${ITEM[kind]}`)
    );
    if (isChoice) expect(words(draw(one, titled))).toBe('');
  });
});

describe('the posts of one channel', () => {
  const posts = [post('mountains', 'High tide'), post('notes', 'Long read')];
  const looks = ['list', 'rows', 'cards'].map((look) => ({ kind: 'posts', look }));
  const some = [...looks, { kind: 'pictures', look: 'rows' }, { kind: 'pictures', look: 'cards' }];

  it.each(some)('are the only ones, $kind as $look', (block) => {
    const client = clientWith({ channels: ['mountains', 'notes'], posts });
    const html = words(draw(client, { ...block, include: ['notes'] }));
    expect(html).toContain('Long read');
    expect(html).not.toContain('High tide');
  });

  it.each(some)('are not everyone’s while the channel isn’t known, $kind as $look', (block) => {
    const loading = clientWith({ channels: ['mountains'], posts });
    loading.removeQueries({ queryKey: ['channels'] });
    for (const client of [loading, clientWith({ channels: ['mountains'], posts })])
      expect(words(draw(client, { ...block, include: ['notes'] }))).not.toMatch(
        /High tide|Long read/
      );
  });
});

it('leaves out the empty channels before it counts', () => {
  const client = clientWith({
    channels: ['mountains', 'notes', 'bread'],
    posts: [post('notes', 'Long read'), post('bread', 'Rye')],
  });
  const html = words(draw(client, { kind: 'channels', look: 'cards', limit: 1 }));
  expect(html).toContain('notes');
  expect(html).not.toMatch(/mountains|bread/);
});

it('leaves out the title of whole posts when the only post can not be drawn as one', () => {
  const client = clientWith({ channels: ['notes'], posts: [post('notes')] });
  expect(words(draw(client, { kind: 'posts', look: 'list', title: 'My list' }))).toBe('');
});

it('draws only the rows that have posts, and no message above them', () => {
  const client = clientWith({
    channels: ['mountains', 'notes'],
    posts: [post('notes', 'Long read')],
  });
  const html = words(draw(client, { kind: 'posts', look: 'rows' }));
  expect(html).toContain('Long read');
  expect(html).not.toMatch(/mountains|Nothing/);
});

it('draws a banner only when the owner has one', () => {
  const client = clientWith({});
  expect(draw(client, { kind: 'banner' })).not.toContain('min-h-40');
  client.setQueryData(['site-data'], {
    owner: {},
    home: { templateSettings: { imageFileId: 'x', headerImageKey: 'headr_key' } },
  });
  expect(draw(client, { kind: 'banner' })).toContain('min-h-40');
});

it.each(EVERY)('lines up as the container it is in, $kind as $look', ({ kind, look }) => {
  const client = clientWith({
    channels: ['mountains', 'notes'],
    posts: [post('mountains', 'High tide'), post('notes', 'Long read')],
    has: true,
  });
  const block = { kind, look, title: 'My list', ...(kind === 'links' && { columns: 1 }) };
  const inBox = (align: string) => draw(client, { kind: 'box', align, blocks: [block] });
  const [start, center] = [inBox('start'), inBox('center')].map((html) =>
    html.slice(html.indexOf('My list'))
  );
  // As wide as its container and full of cells, it has nothing to line up
  if (
    [
      'channels cards',
      'posts cards',
      'pictures cards',
      'pictures rows',
      'connections cards',
    ].includes(`${kind} ${look}`)
  )
    return;
  const centred = (html: string) => html.match(/ms-auto me-auto|justify-center/g)?.length ?? 0;
  expect(centred(center)).toBeGreaterThan(centred(start));
});

it('opens the owner’s own link where they meant, also without its https', () => {
  const client = clientWith({});
  const own = (...targets: string[]) => {
    client.setQueryData(
      ['links', ''],
      targets.map((target, id) => ({ id: `${id}`, text: target, target, priority: id }))
    );
    const html = draw(client, { kind: 'links' });
    return [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  };
  expect(own('example.com', 'https://example.com/a', ' www.example.com/b ')).toEqual([
    'https://example.com',
    'https://example.com/a',
    'https://www.example.com/b',
  ]);
  const others = [
    'mailto:a@example.com',
    'tel:+4512345678',
    'sms:+4512345678',
    'whatsapp:send?phone=45',
    'tg:resolve?domain=x',
    'geo:55.6,12.5',
    '/linked',
  ];
  expect(own(...others)).toEqual(others);
  expect(own('example.com:8443/shop')).toEqual(['https://example.com:8443/shop']);
  expect(
    own(
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'java\tscript:alert(1)',
      'vbscript:x',
      'data:text/html,x',
      '//evil.example',
      '/\\evil.example',
      'not an address'
    )
  ).toEqual([]);
});

it.each(['cards', 'list'])('opens the link of an experience the same way, as %s', (look) => {
  const client = clientWith({});
  const experience = (link: string) => {
    client.setQueryData(['biography', ''], { experience: [{ id: 'e', title: 'Baker', link }] });
    return /href="([^"]*)"/.exec(draw(client, { kind: 'experience', look }))?.[1];
  };
  expect(experience('example.com/a')).toBe('https://example.com/a');
  expect(experience('whatsapp:send?phone=45')).toBe('whatsapp:send?phone=45');
  expect(experience('/linked')).toBe('/linked');
  expect(experience('javascript:alert(1)')).toBeUndefined();
});

it.each(['center', 'end'])('lines up a title as its list in a grid, at the %s', (align) => {
  const client = clientWith({ has: true });
  const blocks = [{ kind: 'links', title: 'My list' }];
  const html = draw(client, { kind: 'grid', align, blocks });
  expect(html).toMatch(new RegExp(`<h2 class="[^"]*text-${align}[^"]*">My list`));
  expect(html).toContain(`justify-${align}`);
});
