import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isSafeReturnUrl } from './useAuth';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ OwnerClient: class {} }));

describe('isSafeReturnUrl', () => {
  beforeAll(() => {
    vi.stubGlobal('window', { location: { origin: 'https://frodo.example.com' } });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    '/',
    '/owner',
    '/owner/connections?tab=1#top',
    '/api/owner/v1/youauth/authorize?redirect_uri=https%3A%2F%2Fsam.example.com%2Fcallback',
    'https://frodo.example.com/api/owner/v1/youauth/authorize?client_id=x',
  ])('follows %j, on this identity', (url) => {
    expect(isSafeReturnUrl(url)).toBe(true);
  });

  it.each([
    null,
    undefined,
    '',
    'https://evil.example.com',
    'https://frodo.example.com.evil.example.com',
    '//evil.example.com',
    '/\\evil.example.com',
    // A browser drops tabs and line breaks from an address, which leaves //evil.example.com
    '/\t/evil.example.com',
    '/\n/evil.example.com',
    '/\r\\evil.example.com',
    'javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,hi',
    'homebase://signed-up',
  ])('refuses %j', (url) => {
    expect(isSafeReturnUrl(url)).toBe(false);
  });
});
