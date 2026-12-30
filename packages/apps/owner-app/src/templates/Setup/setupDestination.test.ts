import { describe, expect, it, vi } from 'vitest';
import { setupDestination } from './setupDestination';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({
  CHAT_ROOT_PATH: '/apps/chat',
  OwnerClient: class {},
}));

vi.stubGlobal('window', { location: { origin: 'https://frodo.example.com' } });

const destination = (input: Partial<Parameters<typeof setupDestination>[0]>) =>
  setupDestination({
    appReturnUrl: null,
    returnUrl: null,
    finishedHere: true,
    hostname: 'frodo.example.com',
    ...input,
  });

describe('setupDestination', () => {
  it('opens Chat when setup finished here and nothing else asked for the owner', () => {
    expect(destination({})).toBe('/apps/chat');
  });

  it("counts the owner console's home as nothing asked", () => {
    expect(destination({ returnUrl: '/owner' })).toBe('/apps/chat');
    expect(destination({ returnUrl: '/owner/' })).toBe('/apps/chat');
  });

  it('follows any other returnUrl', () => {
    for (const returnUrl of [
      '/owner/youauth/authorize?client_id=app&state=1',
      '/owner/connections',
      '/owner?tab=1',
      '/ownership',
    ])
      expect(destination({ returnUrl })).toBe(returnUrl);
  });

  it('never follows a returnUrl off this identity', () => {
    for (const returnUrl of ['https://evil.example.com', '//evil.example.com', 'javascript:alert(1)']) {
      expect(destination({ returnUrl })).toBe('/apps/chat');
      expect(destination({ returnUrl, finishedHere: false })).toBe('/owner');
    }
  });

  it('returns to the app that started the sign-up, with the domain, before anything else', () => {
    for (const finishedHere of [true, false])
      for (const returnUrl of [null, '/owner', '/owner/connections'])
        expect(
          destination({ appReturnUrl: 'homebase-chat://signup?x=1', returnUrl, finishedHere })
        ).toBe('homebase-chat://signup?x=1&domain=frodo.example.com');
  });

  it("ignores a stored return that is not one of our apps'", () => {
    expect(destination({ appReturnUrl: 'https://evil.example.com' })).toBe('/apps/chat');
  });

  it('sends an owner who was already set up where they went before', () => {
    const alreadySetUp = (returnUrl: string | null) =>
      destination({ returnUrl, finishedHere: false });
    expect(alreadySetUp(null)).toBe('/owner');
    expect(alreadySetUp('/owner')).toBe('/owner');
    expect(alreadySetUp('/owner/')).toBe('/owner/');
    expect(alreadySetUp('/owner/connections')).toBe('/owner/connections');
  });
});
