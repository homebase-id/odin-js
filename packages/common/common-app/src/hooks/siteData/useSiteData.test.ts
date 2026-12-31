import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';

vi.stubGlobal('window', { location: { hostname: 'frodo.dotyou.cloud', pathname: '/' } });
const { orSaved, siteDataStaleTime, withPublishedSite } = await import('./useSiteData');

type Settings = Parameters<typeof withPublishedSite>[1];
const signedIn = (settings: object) => ({
  owner: { displayName: 'Frodo' },
  home: { templateSettings: { themeId: '222', tabs: 'true', ...settings } as Settings },
});
const published = (settings: object) => settings as Settings;

it('gives someone signed in the published site, and the rest as the api has it', () => {
  const site = { pages: [] };
  expect(
    withPublishedSite(signedIn({ site: { pages: ['newer'] } }), published({ themeId: '111', site }))
  ).toEqual(signedIn({ site }));
});

it('gives them none when the published settings have none', () => {
  expect(
    withPublishedSite(signedIn({ site: { pages: [] } }), published({ themeId: '222' })).home
      .templateSettings
  ).toMatchObject({ themeId: '222', site: undefined });
});

it('keeps what the api gave when the published settings couldn’t be read', () => {
  const data = signedIn({ site: { pages: [] } });
  expect(withPublishedSite(data, undefined)).toEqual(data);
});

it('keeps the saved settings that couldn’t be read again', () => {
  const saved = signedIn({});
  expect(orSaved({}, saved)).toEqual(saved);
  expect(orSaved({ owner: { displayName: 'Sam' } }, saved)).toEqual({
    ...saved,
    owner: { displayName: 'Sam' },
  });
  expect(orSaved({}, undefined)).toEqual({ owner: {}, home: {} });
});

it.each([
  ['shows what an earlier page load saved and fetches it again', -60_000, 1],
  ['keeps what this page load fetched', 1000, 0],
])('%s', (_, age, times) => {
  const queryClient = new QueryClient();
  const queryKey = ['site-data'];
  queryClient.setQueryData(queryKey, 'saved', { updatedAt: Date.now() + age });
  const queryFn = vi.fn(async () => 'current');
  const observer = new QueryObserver(queryClient, {
    queryKey,
    queryFn,
    staleTime: siteDataStaleTime,
  });
  expect(observer.getCurrentResult().data).toBe('saved');
  observer.subscribe(() => {})();
  expect(queryFn).toHaveBeenCalledTimes(times);
});
