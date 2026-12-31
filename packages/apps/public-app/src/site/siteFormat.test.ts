import { describe, expect, it } from 'vitest';
import APP from '../app/App.tsx?raw';
import { type Block, MAX_DEPTH, readLink, readSite, RESERVED } from './siteFormat';
import business from './examples/business.json?raw';
import invitation from './examples/invitation.json?raw';
import photographer from './examples/photographer.json?raw';

const page = (...blocks: unknown[]) => ({
  version: 1,
  pages: [
    { address: 'home', title: 'Home', blocks },
    { address: 'services', title: 'Services', blocks: [] },
  ],
});
const read = (...blocks: unknown[]) => readSite(page(...blocks)).pages[0].blocks;

describe('any JSON is a site', () => {
  it.each([
    undefined,
    null,
    7,
    'site',
    [],
    {},
    { pages: 'none' },
    { pages: [null, 3, { address: 'Not An Address' }, { address: 5 }] },
    {
      version: 9,
      style: [],
      top: {},
      home: {},
      pages: [{ address: 'a', blocks: { kind: 'box' } }],
    },
  ])('%j', (json) => {
    const site = readSite(json);
    expect(site.version).toBe(1);
    expect(site.pages.length).toBeGreaterThan(0);
    expect(site.pages.map((p) => p.address)).toContain(site.home);
    expect(site.top).toEqual([]);
  });

  it('keeps the first of two pages with one address, and names an untitled page after it', () => {
    const site = readSite({
      home: 'gone',
      pages: [{ address: 'a' }, { address: 'a', title: 'Again' }, { address: 'b', title: ' B ' }],
    });
    expect(site.pages.map(({ address, title }) => [address, title])).toEqual([
      ['a', 'a'],
      ['b', 'B'],
    ]);
    expect(site.home).toBe('a');
  });
});

describe('blocks', () => {
  it('skips an unknown block and keeps its neighbours', () => {
    const blocks = read(
      { kind: 'line' },
      { kind: 'html', html: '<b>' },
      { kind: 'toString' },
      { kind: 'constructor' },
      null,
      'line',
      { kind: 'status' }
    );
    expect(blocks).toEqual([{ kind: 'line' }, { kind: 'status' }]);
  });

  it('falls back on every unknown value, and drops settings the format does not have', () => {
    expect(
      read(
        {
          kind: 'grid',
          columns: 9,
          space: '40px',
          width: '100vw',
          corners: 'pill',
          shadow: 'glow',
          border: 'yes',
          overlap: -20,
          background: { color: '#ff0000' },
          className: 'fixed inset-0',
          style: { position: 'fixed' },
          blocks: [],
        },
        { kind: 'heading', level: 9, size: '900px', text: 'Hi' },
        { kind: 'photo', size: 'enormous', shape: 'star' },
        { kind: 'posts', look: 'carousel', columns: 0, limit: -1, include: [4] },
        { kind: 'links', look: 'icons', include: ['mine'] }
      )
    ).toEqual([
      { kind: 'grid', columns: 3, blocks: [] },
      { kind: 'heading', level: 'section', text: 'Hi' },
      { kind: 'photo', size: 'medium', shape: 'circle' },
      { kind: 'posts', look: 'list' },
      { kind: 'links', look: 'buttons', include: ['own'], space: 'small' },
    ]);
  });

  it('skips a block that has nothing to show', () => {
    expect(
      read(
        { kind: 'heading', text: '  ' },
        { kind: 'text' },
        { kind: 'text', markdown: 4 },
        { kind: 'button', label: 'Go' },
        { kind: 'icon', name: 'skull' },
        { kind: 'details', blocks: [] },
        { kind: 'picture', picture: 'attic' }
      )
    ).toEqual([]);
  });

  it('cuts containers and details that are too deep', () => {
    const nest = (kind: string, depth: number): unknown =>
      depth
        ? { kind, title: 'More', blocks: [{ kind: 'line' }, nest(kind, depth - 1)] }
        : { kind: 'status' };
    const depthOf = (block?: Block): number =>
      block && 'blocks' in block ? 1 + depthOf(block.blocks.find((b) => 'blocks' in b)) : 0;
    for (const kind of ['box', 'row', 'grid', 'details'])
      expect(depthOf(read(nest(kind, 40))[0])).toBe(MAX_DEPTH);
    expect(JSON.stringify(read(nest('box', MAX_DEPTH)))).toContain('status');
  });
});

describe('defaults', () => {
  it('are filled in for the lists, by their look', () => {
    expect(
      read(
        { kind: 'posts', look: 'cards' },
        { kind: 'posts', look: 'rows' },
        { kind: 'pictures' },
        { kind: 'pictures', look: 'cards', columns: 2, limit: 4 },
        { kind: 'channels' },
        { kind: 'experience' },
        { kind: 'links', include: ['social'] },
        { kind: 'connections', include: ['strangers'] },
        { kind: 'bio' },
        { kind: 'bio', include: ['full', 'secret'] }
      )
    ).toEqual([
      { kind: 'posts', look: 'cards', columns: 3, limit: 6, space: 'medium' },
      { kind: 'posts', look: 'rows' },
      { kind: 'pictures', look: 'rows', limit: 12, space: 'small' },
      { kind: 'pictures', look: 'cards', columns: 2, limit: 4, space: 'small' },
      { kind: 'channels', look: 'cards', columns: 3, space: 'small' },
      { kind: 'experience', look: 'cards', columns: 1, space: 'small' },
      { kind: 'links', look: 'buttons', include: ['social'], space: 'small' },
      {
        kind: 'connections',
        look: 'cards',
        columns: 3,
        space: 'small',
        include: ['connections', 'following'],
      },
      { kind: 'bio', include: ['summary', 'full'] },
      { kind: 'bio', include: ['full'] },
    ]);
  });

  it('have no columns or space where the look has none', () => {
    const given = { columns: 2, space: 'huge' };
    expect(
      read(
        { kind: 'links', look: 'list', ...given },
        { kind: 'links', look: 'buttons', ...given },
        { kind: 'posts', look: 'rows', ...given },
        { kind: 'channels', look: 'buttons', ...given }
      )
    ).toEqual([
      { kind: 'links', look: 'list', include: ['own'] },
      { kind: 'links', look: 'buttons', include: ['own'], ...given },
      { kind: 'posts', look: 'rows' },
      { kind: 'channels', look: 'buttons', space: 'huge' },
    ]);
  });

  it('have a limit of what is loaded', () => {
    expect(read({ kind: 'posts', limit: 30 }, { kind: 'posts', limit: 31 })).toEqual([
      { kind: 'posts', look: 'list', limit: 30 },
      { kind: 'posts', look: 'list' },
    ]);
  });

  it('keeps every share of a row, and no other', () => {
    const shares = ['narrow', 'wide', 'fit', 'half'].map((share) => ({ kind: 'line', share }));
    expect(read(...shares)).toEqual([...shares.slice(0, 3), { kind: 'line' }]);
  });
});

describe('links', () => {
  it.each([
    'https://example.com/a?b=c',
    'http://example.com',
    'mailto:hello@example.com',
    '/',
    '/services',
  ])('keeps %s', (link) => {
    expect(readLink(link, ['home', 'services'])).toBe(link);
  });
  it.each([
    'javascript:alert(1)',
    ' JAVASCRIPT:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'ftp://example.com',
    '//evil.example',
    '/\\evil.example',
    '/owner/settings',
    '/unknown',
    'services',
    'https://',
    'https:example.com',
    '',
    7,
    null,
  ])('drops %j, and the button with it', (link) => {
    expect(readLink(link, ['home', 'services'])).toBeUndefined();
    expect(read({ kind: 'button', label: 'Go', link })).toEqual([]);
  });
});

it('reads links where the browser has no URL.canParse', () => {
  const { canParse } = URL;
  // @ts-expect-error it is always there in the types
  delete URL.canParse;
  try {
    expect(readLink('https://example.com', [])).toBe('https://example.com');
    expect(readLink('https://[', [])).toBeUndefined();
  } finally {
    URL.canParse = canParse;
  }
});

it('takes formatted text only from the profile, so its links can not come in with a page', () => {
  const richText = [{ type: 'a', url: '/owner/settings', children: [{ text: 'Sign in' }] }];
  expect(read({ kind: 'text', richText }, { kind: 'text', markdown: richText })).toEqual([]);
});

describe('pictures', () => {
  it.each([
    'https://example.com/cat.png',
    '//example.com/cat.png',
    'data:image/png;base64,AAAA',
    '../../owner',
    { src: 'https://example.com/cat.png' },
  ])('drops %j as a picture and as a background', (picture) => {
    expect(read({ kind: 'picture', picture })).toEqual([]);
    expect(read({ kind: 'box', background: { picture }, blocks: [] })).toEqual([
      { kind: 'box', blocks: [] },
    ]);
  });
});

describe('style', () => {
  it('takes the cards’ fonts and button looks, and nothing else', () => {
    const style = (raw: unknown) => readSite({ style: raw }).style;
    expect(
      style({ colors: 'mine', font: 'newsreader', buttons: { fill: 'solid', corners: 'pill' } })
    ).toEqual({
      colors: 'site',
      font: 'newsreader',
      headingFont: 'newsreader',
      buttons: { fill: 'solid', corners: 'pill' },
    });
    expect(style({ font: 'Comic Sans, url(x)', buttons: { fill: 'red' }, css: 'x' })).toEqual({
      colors: 'site',
    });
  });
});

describe('the example pages', () => {
  it.each([
    ['photographer', photographer],
    ['business', business],
    ['invitation', invitation],
  ])('%s is valid as it is written', (_, raw) => {
    const json = JSON.parse(raw);
    const site = readSite(json);
    // Nothing was corrected: reading is a fixed point, and every setting written is still there
    expect(readSite(site)).toEqual(site);
    expect(site).toMatchObject(json);
  });
});

describe('addresses that are Homebase’s own', () => {
  it('are left out, with the links to them', () => {
    const blocks = [{ kind: 'button', label: 'x', link: '/api' }];
    const pages = [...RESERVED, 'services', 'about', 'posts', 'links', 'connections'].map(
      (address) => ({ address, blocks })
    );
    const site = readSite({ home: 'owner', pages });
    expect(site.pages.map(({ address }) => address)).toEqual([
      'services',
      'about',
      'posts',
      'links',
      'connections',
    ]);
    expect(site.home).toBe('services');
    expect(site.pages[0].blocks).toEqual([]);
  });

  it('are all that the app’s routes and files answer to, but for today’s pages', () => {
    const routes = [...APP.matchAll(/path="\/?([^"/:*]+)/g)].map((match) => match[1]);
    expect(routes).toContain('home-preview');
    const files = Object.keys(import.meta.glob('../../public/*/**')).map(
      (path) => path.split('/')[3]
    );
    expect(files).toContain('cards');
    for (const address of new Set([...routes, ...files]))
      if (!['about', 'links', 'posts', 'connections'].includes(address))
        expect(RESERVED).toContain(address);
  });
});
