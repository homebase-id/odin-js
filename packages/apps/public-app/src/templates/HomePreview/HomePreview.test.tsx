import { renderToStaticMarkup } from 'react-dom/server';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DotYouClientProvider } from '@homebase-id/common-app';
import { expect, it, vi } from 'vitest';
import { unnamedIn } from '../../testing/unnamed';
import HomePreview from './HomePreview';

let isOwner = false;
let activeSite: unknown;
vi.hoisted(() => {
  vi.stubGlobal('window', { btoa, location: { hostname: 'frodo.dotyou.cloud', pathname: '/' } });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('@homebase-id/common-app', async (original) => ({
  ...(await original<object>()),
  useSiteData: () => ({
    data: { owner: {}, home: { templateSettings: { themeId: '444', site: activeSite } } },
  }),
  useDotYouClientContext: () => ({
    isOwner: () => isOwner,
    isAuthenticated: () => isOwner,
    getLoggedInIdentity: () => undefined,
  }),
}));

// It is made in the browser, so here it is only which one
vi.mock('../../freePage/FreePageView', () => ({
  FreePageView: ({ page }: { page: { document: string } }) => <p>{page.document}</p>,
}));

const siteOf = (text: string) => ({
  pages: [
    { address: 'home', blocks: [{ kind: 'button', label: 'Next', link: '/two' }] },
    { address: 'two', blocks: [{ kind: 'heading', text }] },
  ],
});
const file = (fileId: string, content: object) => ({
  fileId,
  fileMetadata: { appData: { content } },
});

const TEMPLATES = [{ id: 'shop', name: 'A shop', site: siteOf('From the shop') }];

const preview = (query: string, sites?: object[], templates: object[] | null = TEMPLATES) => {
  const client = new QueryClient();
  if (templates) client.setQueryData(['homepage-templates'], templates);
  if (sites) {
    client.setQueryData(['own-sites'], sites);
    client.setQueryData(
      ['own-site', 'mine'],
      file('mine', { name: 'Mine', site: siteOf('My own') })
    );
    client.setQueryData(['own-site', 'gone'], null);
    client.setQueryData(
      ['own-site', 'free'],
      file('free', { name: 'Free', kind: 'page', document: 'My draft', files: [] })
    );
  }
  client.setQueryData(['public-page', 'public'], { document: 'My free homepage', files: [] });
  client.setQueryData(['public-page', 'lost'], null);
  return renderToStaticMarkup(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[`/home-preview?${query}`]}>
          <DotYouClientProvider>
            <HomePreview />
          </DotYouClientProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>
  );
};

it('draws a site of the owner’s for the owner, and lists them beside the templates', () => {
  isOwner = true;
  const sites = [file('mine', { name: 'Mine' }), file('other', { name: 'Work in progress' })];
  const html = preview('own=mine', sites);
  expect(html).toContain('href="/home-preview?own=mine&amp;page=two"');
  expect(html).toMatch(/<option value="[^"]*own=mine" selected="">Mine</);
  for (const name of ['Your page today', 'A shop', 'Work in progress'])
    expect(html).toContain(`>${name}</option>`);
  expect(preview('own=mine&page=two', sites)).toContain('My own');
  expect(preview('own=gone', sites)).toContain('404');
});

it('tells anyone else nothing: a file’s address is as good as none', () => {
  isOwner = false;
  const plain = preview('');
  expect(plain).toContain('>Your page today</option>');
  for (const query of ['own=mine', 'own=gone', 'own=mine&own=other'])
    expect(preview(query)).toBe(plain);
});

it('draws a template', () => {
  isOwner = false;
  expect(preview('site=shop&page=two')).toContain('From the shop');
});

it('draws the active site as the page of today, and the theme’s own without a page in it', () => {
  isOwner = false;
  const classic = preview('');
  activeSite = siteOf('My homepage');
  expect(preview('page=two')).toContain('My homepage');
  expect(preview('site=shop&page=two')).toContain('From the shop');
  activeSite = { pages: [] };
  expect(preview('')).toBe(classic);
  activeSite = undefined;
});

it('has one <main>, and a name for everything, in whatever it shows', () => {
  isOwner = true;
  const sites = [file('free', { name: 'Free', kind: 'page' })];
  for (const query of ['', 'site=shop', 'own=mine', 'own=free', 'own=gone'])
    expect(unnamedIn(preview(query, sites)), query).toEqual([]);
});

it('waits for the templates only to draw one', () => {
  isOwner = false;
  for (const query of ['', 'site=today'])
    expect(preview(query, undefined, null)).toContain('>Your page today</option>');
  expect(preview('site=shop', undefined, null)).toBe('');
});

it('draws a free page: a draft for its owner, the active one for anyone', () => {
  const draft = 'own=free';
  isOwner = true;
  expect(preview(draft, [file('free', { name: 'Free', kind: 'page' })])).toContain(
    '<p>My draft</p>'
  );
  isOwner = false;
  expect(preview(draft)).not.toContain('My draft');

  const classic = preview('');
  activeSite = { kind: 'page', fileId: 'public' };
  expect(preview('')).toContain('<p>My free homepage</p>');
  expect(preview('site=shop&page=two')).toContain('From the shop');
  activeSite = { kind: 'page', fileId: 'lost' };
  expect(preview('')).toBe(classic);
  activeSite = undefined;
});
