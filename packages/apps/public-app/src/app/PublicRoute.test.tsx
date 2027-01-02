import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { unnamedIn } from '../testing/unnamed';
import { PublicRoute } from './App';

let themeId: string | undefined;
let isOwner = false;
let isAuthenticated = false;
vi.hoisted(() => {
  vi.stubGlobal('window', { btoa, location: { hostname: 'frodo.dotyou.cloud', pathname: '/' } });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: class {} }));
vi.mock('../hooks/auth/useAuth', () => ({ useValidateAuthorization: () => undefined }));
vi.mock('@homebase-id/common-app', async (original) => ({
  ...(await original<object>()),
  useSiteData: () => ({ data: { home: { templateSettings: { themeId } } }, isFetched: true }),
  useDotYouClientContext: () => ({
    isOwner: () => isOwner,
    isAuthenticated: () => isAuthenticated,
  }),
}));

const at = (address: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[address]}>
      <PublicRoute>the page</PublicRoute>
    </MemoryRouter>
  );

it('shows a placeholder while the homepage is off, but for the owner’s preview', () => {
  for (themeId of [undefined, '0']) {
    [isOwner, isAuthenticated] = [true, true];
    expect(at('/home-preview?own=x')).toBe('the page');
    for (const address of ['/', '/posts', '/home-preview/x'])
      expect(at(address)).toContain('This is a registered');
    expect(unnamedIn(at('/'))).toEqual([]);

    for ([isOwner, isAuthenticated] of [
      [false, false],
      [false, true],
      [true, false],
    ])
      expect(at('/home-preview?own=x')).toContain('This is a registered');
    expect(unnamedIn(at('/'))).toEqual([]);
  }
});

it('shows every page while it is on', () => {
  themeId = '222';
  [isOwner, isAuthenticated] = [false, false];
  for (const address of ['/', '/home-preview']) expect(at(address)).toBe('the page');
});
