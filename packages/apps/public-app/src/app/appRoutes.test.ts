import { HOME_ROOT_PATH, PREVIEW_ROOT } from '@homebase-id/common-app';
import { readFileSync } from 'node:fs';
import { matchRoutes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } }));
// Registers itself with the browser when it is imported
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { routes, addresses }: { routes: string[]; addresses: Record<string, boolean> } = JSON.parse(
  read('./__fixtures__/app-routes.json')
);

// The server has the same fixture (odin-core Odin.Services.Tests/PublicPage/Fixtures). It answers 404 at any other address
// that isn't a page of the site, so a new route goes into its AppRoutes.cs too, and is released there first.
it('the server knows every route of the app', () => {
  const app = read('./App.tsx');
  const named = [...app.matchAll(/\spath="\/?([^"*]+)"/g)].map(([, path]) => `/${path}`);
  expect(app.match(/\spath=\{\w+\}/g)).toEqual([' path={HOME_ROOT_PATH}', ' path={PREVIEW_ROOT}']);
  expect([HOME_ROOT_PATH, PREVIEW_ROOT, ...named].sort()).toEqual([...routes].sort());
});

it.each(Object.entries(addresses))('%s is an address of the app: %s', (address, isRoute) => {
  expect(!!matchRoutes(routes.map((path) => ({ path })), address)).toBe(isRoute);
});
