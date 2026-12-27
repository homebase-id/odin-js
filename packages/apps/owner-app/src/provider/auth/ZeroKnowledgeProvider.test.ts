import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import { uint8ArrayToBase64 } from '@homebase-id/js-lib/helpers';
import {
  ensureZeroKnowledgeKeys,
  getZkMasterKey,
  openZkMasterKeyWithPassword,
  sealAppKeysForSignIn,
} from './ZeroKnowledgeProvider';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ OWNER_ZK_MASTER_KEY: 'zk', t: (text: string) => text }));

const masterKey = new Uint8Array([1, 2, 3]);
// A key locked with a session key is that session key's bytes; it opens only with the same session key.
vi.mock('@homebase-id/js-lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/auth')>()),
  openZkMasterKey: async () => masterKey,
  zkLock: async (_key: Uint8Array, sessionKey: Uint8Array) => sessionKey.join(),
  zkOpen: async (locked: string, sessionKey: Uint8Array) => {
    if (locked !== sessionKey.join()) throw new Error('wrong key');
    return masterKey;
  },
  makeZkDriveKeys: async () => ({ request: {} }),
  makeSigningKey: async () => ({}),
  // An app's key is its slug; the app slugged 'broken' can't have one
  makeAppKeyBackfill: async (app: { appSlug: string }) => {
    if (app.appSlug === 'broken') throw new Error('no key');
    return { appKey: app.appSlug, locked: `locked ${app.appSlug}` };
  },
  sealAppKeyToSignIn: async (appKey: string, publicKey: string) =>
    `${appKey} sealed to ${publicKey}`,
}));

vi.mock('@homebase-id/js-lib/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/core')>()),
  getDrivesByType: async () => ({ results: [] }),
}));

const storage = new Map<string, string>();
vi.stubGlobal('window', {
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  },
});
beforeEach(() => storage.clear());
afterEach(() => vi.restoreAllMocks());

const status = { zkSaltKek64: 'salt', recoveryPhrase: 'onDevice' };

/** A client whose session-key reads answer, in turn, from `sessionKeys`: a key, or an error to throw. */
const clientWithSessionKeys = (...sessionKeys: (Uint8Array | Error)[]) => {
  const posted: string[] = [];
  const reads = { count: 0 };
  const get = async (url: string) => {
    if (url === '/security/zk') return { data: status };
    if (url === '/security/zk/session-key') {
      reads.count++;
      const next = sessionKeys.shift();
      if (!next) throw new Error('session key read once too often');
      if (next instanceof Error) throw next;
      return { data: { sessionKey64: uint8ArrayToBase64(next) } };
    }
    return { data: [] };
  };
  const post = async (url: string) => {
    posted.push(url);
    return { data: {} };
  };
  const client = { createAxiosClient: () => ({ get, post }) } as unknown as DotYouClient;
  return { client, posted, reads };
};

describe('openZkMasterKeyWithPassword', () => {
  it('opens the key for a session from before session keys, which has none to keep it with', async () => {
    const noSessionKey = Object.assign(new Error('400'), {
      response: { data: { errorCode: 'passwordLoginRequired' } },
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(
      openZkMasterKeyWithPassword(clientWithSessionKeys(noSessionKey).client, 'password')
    ).resolves.toBe(masterKey);
    expect(warn).toHaveBeenCalledWith(expect.any(String), noSessionKey);
  });

  it('fails when the session key could not be read for another reason', async () => {
    const serverError = new Error('500');

    await expect(
      openZkMasterKeyWithPassword(clientWithSessionKeys(serverError).client, 'password')
    ).rejects.toBe(serverError);
  });
});

describe('ensureZeroKnowledgeKeys', () => {
  it("keeps the key with the new session's key after an earlier session's key was read in this page", async () => {
    const before = new Uint8Array([7]);
    const after = new Uint8Array([8]);
    const { client } = clientWithSessionKeys(before, after);
    storage.set('zk', 'kept by an earlier session');
    await getZkMasterKey(client);

    await ensureZeroKnowledgeKeys(client, 'password');

    expect(storage.get('zk')).toBe(after.join());
  });

  it("goes on with the login's other steps when storage won't keep the key", async () => {
    const { client, posted } = clientWithSessionKeys(new Uint8Array([7]));
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await ensureZeroKnowledgeKeys(client, 'password');

    expect(posted).toContain('/security/zk/convert-shard-recovery-drive');
  });

  it("goes on with the login's other steps when the session key can't be read", async () => {
    const { client, posted } = clientWithSessionKeys(new Error('500'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await ensureZeroKnowledgeKeys(client, 'password');

    expect(storage.has('zk')).toBe(false);
    expect(posted).toContain('/security/zk/convert-shard-recovery-drive');
  });
});

describe('getZkMasterKey', () => {
  // The page's last read key is module state shared by these tests, so each uses keys no other test reads.
  it('reads the session key once, so a later network failure still opens the key', async () => {
    const sessionKey = new Uint8Array([9]);
    const { client, reads } = clientWithSessionKeys(sessionKey, new Error('network'));
    storage.set('zk', sessionKey.join());

    expect(await getZkMasterKey(client)).toBe(masterKey);
    expect(await getZkMasterKey(client)).toBe(masterKey);
    expect(reads.count).toBe(1);
  });

  it('opens the key another tab kept after its own login, though this page read the earlier session key', async () => {
    const before = new Uint8Array([10]);
    const after = new Uint8Array([11]);
    const { client } = clientWithSessionKeys(before, after);
    storage.set('zk', before.join());
    expect(await getZkMasterKey(client)).toBe(masterKey);

    storage.set('zk', after.join());

    await expect(getZkMasterKey(client)).resolves.toBe(masterKey);
  });
});

describe('sealAppKeysForSignIn', () => {
  const chat = { appId: '11111111-1111-1111-1111-111111111111', appSlug: 'chat' };
  const filesync = { appId: '22222222-2222-2222-2222-222222222222', appSlug: 'filesync' };
  const broken = { appId: '33333333-3333-3333-3333-333333333333', appSlug: 'broken' };

  it('seals each app named by id (braced or not) or slug from one fetch, and one app failing fails only that app', async () => {
    const fetched: string[] = [];
    const get = async (url: string) => {
      fetched.push(url);
      return { data: [chat, filesync, broken] };
    };
    const client = { createAxiosClient: () => ({ get }) } as unknown as DotYouClient;

    const results = await sealAppKeysForSignIn(
      client,
      [
        `{${chat.appId}}`,
        'FILESYNC',
        `(${filesync.appId})`,
        'broken',
        'not-installed',
        `{${filesync.appId}`,
      ],
      'pk',
      masterKey
    );

    expect(fetched).toEqual(['/security/zk/app-keys']);
    expect(results.slice(0, 3)).toEqual([
      { clientId: `{${chat.appId}}`, sealed: 'chat sealed to pk', locked: 'locked chat' },
      { clientId: 'FILESYNC', sealed: 'filesync sealed to pk', locked: 'locked filesync' },
      {
        clientId: `(${filesync.appId})`,
        sealed: 'filesync sealed to pk',
        locked: 'locked filesync',
      },
    ]);
    // An unbalanced brace isn't an id to the server, nor a slug of any app
    expect(results.slice(3).map((result) => [result.clientId, 'error' in result])).toEqual([
      ['broken', true],
      ['not-installed', true],
      [`{${filesync.appId}`, true],
    ]);
  });
});
