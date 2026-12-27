import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A localStorage that counts its writes; `refuses` makes it take none, as a browser with storage switched off
const fakeStorage = () => {
  const values = new Map<string, string>();
  const storage = {
    writes: 0,
    refuses: false,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.refuses) throw new DOMException('refused', 'QuotaExceededError');
      storage.writes++;
      values.set(key, value);
    },
    removeItem: (key: string) => {
      storage.writes++;
      values.delete(key);
    },
  };
  return storage;
};

describe('isLocalStorageAvailable', () => {
  // The answer is remembered in the module, so every test gets its own copy of it
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('writes to test storage once, however often it is asked', async () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    const { isLocalStorageAvailable } = await import('./BrowserUtil');

    expect(isLocalStorageAvailable()).toBe(true);
    expect(storage.writes, 'the test value written and removed').toBe(2);
    expect(storage.getItem('test')).toBeNull();

    for (let i = 0; i < 50; i++) expect(isLocalStorageAvailable()).toBe(true);
    expect(storage.writes).toBe(2);
  });

  it('writes once for any number of reads of the identity and of request clients', async () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    const { retrieveIdentity, saveIdentity } = await import('../auth/providers/IdentityProvider');
    const { ApiType, DotYouClient } = await import('../core/DotYouClient');

    saveIdentity('frodo.dotyou.cloud');
    const afterSaving = storage.writes;
    expect(afterSaving, 'the test value written and removed, and the identity saved').toBe(3);

    const client = new DotYouClient({ api: ApiType.Guest, hostIdentity: 'frodo.dotyou.cloud' });
    for (let i = 0; i < 20; i++) {
      expect(retrieveIdentity()).toBe('frodo.dotyou.cloud');
      client.createAxiosClient();
    }

    expect(storage.writes).toBe(afterSaving);
  });

  it('says no where there is no localStorage, every time', async () => {
    const { isLocalStorageAvailable } = await import('./BrowserUtil');

    expect(isLocalStorageAvailable()).toBe(false);
    expect(isLocalStorageAvailable()).toBe(false);
  });

  it('says no while storage takes no writes, and yes once it does', async () => {
    const storage = fakeStorage();
    storage.refuses = true;
    vi.stubGlobal('localStorage', storage);
    const { isLocalStorageAvailable } = await import('./BrowserUtil');

    expect(isLocalStorageAvailable()).toBe(false);
    expect(isLocalStorageAvailable()).toBe(false);
    expect(storage.writes).toBe(0);

    storage.refuses = false;
    expect(isLocalStorageAvailable()).toBe(true);
    expect(storage.writes).toBe(2);
  });
});
