import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { useValidateAuthorization } from './useAuth';

const logoutPublic = vi.hoisted(() => vi.fn());
let hasSharedSecret = true;
let isValid = false;
let isOwner = false;
// Nothing runs effects without a browser
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: (effect: () => void) => effect(),
}));
vi.mock('@homebase-id/common-app', () => ({
  useDotYouClient: () => ({ hasSharedSecret, isOwner }),
  logoutPublic,
}));
vi.mock('./useVerifyToken', () => ({
  useVerifyToken: () => ({ data: isValid, isFetchedAfterMount: true }),
}));
const location = { origin: 'https://frodo.dotyou.cloud', pathname: '/', href: '' };
vi.stubGlobal('window', { location });
vi.stubGlobal('document', { referrer: '' });
vi.spyOn(console, 'error').mockImplementation(() => undefined);

const Page = () => {
  useValidateAuthorization();
  return null;
};
const logoutsAt = (address: string) => {
  logoutPublic.mockClear();
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[address]}>
      <Page />
    </MemoryRouter>
  );
  return logoutPublic.mock.calls;
};

it('comes back after a session that is over, only on a link that signs in', () => {
  for (const address of ['/?youauth-logon=sam.example', '/posts/x?youauth-logon=sam.example#y'])
    expect(logoutsAt(address)).toEqual([[`https://frodo.dotyou.cloud${address}`]]);
  expect(logoutsAt('/posts?a=b')).toEqual([[undefined]]);

  // It would be ended again
  [hasSharedSecret, isValid] = [false, true];
  expect(logoutsAt('/?youauth-logon=sam.example')).toEqual([[undefined]]);
  hasSharedSecret = true;
  expect(logoutsAt('/?youauth-logon=sam.example')).toEqual([]);
});

it.each([
  ['/', '/owner'],
  ['/?view=other', '/owner'],
  ['/?view=site', ''],
])('sends the owner who opens %s to "%s"', (address, sentTo) => {
  [hasSharedSecret, isValid, isOwner, location.href] = [true, true, true, ''];
  logoutsAt(address);
  expect(location.href).toBe(sentTo);
});
