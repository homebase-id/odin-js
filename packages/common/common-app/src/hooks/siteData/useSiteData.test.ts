import { expect, it, vi } from 'vitest';

vi.stubGlobal('window', { location: { hostname: 'frodo.dotyou.cloud', pathname: '/' } });
const { withPublishedSite } = await import('./useSiteData');

type Settings = Parameters<typeof withPublishedSite>[1];
const signedIn = (settings: object) => ({
  owner: { displayName: 'Frodo' },
  home: { templateSettings: { themeId: '222', tabs: 'true', ...settings } as Settings },
});
const published = (settings: object) => settings as Settings;

it('gives someone signed in the published site, and the rest as the api has it', () => {
  const site = { pages: [] };
  expect(
    withPublishedSite(
      signedIn({ site: { pages: ['newer'] }, siteId: 'newer' }),
      published({ themeId: '111', site, siteId: 'public' })
    )
  ).toEqual(signedIn({ site, siteId: 'public' }));
});

it('gives them none when none is published', () => {
  for (const none of [undefined, published({ themeId: '222' })])
    expect(
      withPublishedSite(signedIn({ site: { pages: [] }, siteId: 'x' }), none).home.templateSettings
    ).toMatchObject({ themeId: '222', site: undefined, siteId: undefined });
});
