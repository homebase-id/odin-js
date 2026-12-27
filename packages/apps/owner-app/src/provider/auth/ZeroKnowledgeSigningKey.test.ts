import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import { getRandom16ByteArray, uint8ArrayToBase64 } from '@homebase-id/js-lib/helpers';
import {
  ZkAppKeys,
  ZkAppKeysRequest,
  ZkKeysRequest,
  ZkSigningKeyRequest,
  ZkStatus,
  makeSigningKey,
  makeZkKeys,
  openZkMasterKey,
  zkLock,
  zkOpen,
} from '@homebase-id/js-lib/auth';
import { backfillAppKeys, ensureZeroKnowledgeKeys } from './ZeroKnowledgeProvider';

// The identity's signing key (odin-core docs/owner-keys.md, "The signing key") as the owner console makes it at
// login and gives an app that may sign its copy, with the browser's real keys against a server that, like the real
// one, stores what it is given and opens nothing. odin-core's SigningKeyTests play the server's side.

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ OWNER_ZK_MASTER_KEY: 'zk', t: (text: string) => text }));

vi.mock('@homebase-id/js-lib/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/core')>()),
  getDrivesByType: async () => ({ results: [] }),
}));

const storage = new Map<string, string>();
vi.stubGlobal('window', {
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  },
});
beforeEach(() => storage.clear());
afterEach(() => vi.restoreAllMocks());

const PASSWORD = 'a password';
const SIGNING_KEY_ROUTE = '/security/zk/signing-key';
const APP_KEYS_ROUTE = '/security/zk/app-keys';

const refusal = (errorCode: string) =>
  Object.assign(new Error('400'), { response: { data: { errorCode } } });

interface ServerApp {
  appId: string;
  appSlug: string;
  maySignDocuments: boolean;
  zkMasterKeyEncryptedAppKey?: string;
  zkAppKeyEncryptedSigningPrivateKey?: string;
}

const app = (number: number, appSlug: string, extra: Partial<ServerApp> = {}): ServerApp => ({
  appId: `${number}`.repeat(8) + '-0000-4000-8000-000000000000',
  appSlug,
  maySignDocuments: true,
  ...extra,
});

/** An identity's server: the routes the console calls, with the signing key's rules as odin-core has them. */
const makeServer = (keys: ZkKeysRequest | undefined, apps: ServerApp[] = []) => {
  const server = {
    keys,
    signingKey: undefined as ZkSigningKeyRequest | undefined,
    apps,
    sent: [] as { url: string; body: unknown }[],
    statusReads: 0,
    /** Runs when a signing key arrives, before it is looked at: another login getting there first, or a failure. */
    beforeSigningKeyIsStored: undefined as (() => void) | undefined,

    storeSigningKey: (request: ZkSigningKeyRequest) => {
      if (server.signingKey) throw refusal('zeroKnowledgeKeysAlreadySet');
      server.signingKey = request;
      // A copy can only be left from an earlier key
      for (const a of server.apps) a.zkAppKeyEncryptedSigningPrivateKey = undefined;
    },

    status: (): ZkStatus => ({
      zkSaltKek64: server.keys?.zkSaltKek64 ?? null,
      zkKekEncryptedZkMasterKey: server.keys?.zkKekEncryptedZkMasterKey ?? null,
      recoveryPhrase: 'takenOver',
      hasPasswordCopy: true,
      signingPublicKeyJwk: server.signingKey?.signingPublicKeyJwk ?? null,
      zkMasterKeyEncryptedSigningPrivateKey:
        server.signingKey?.zkMasterKeyEncryptedSigningPrivateKey ?? null,
    }),

    saveAppKeys: (request: ZkAppKeysRequest) => {
      const target = server.apps.find((a) => a.appId === request.appId);
      if (!target) throw refusal('appNotRegistered');
      if (request.zkMasterKeyEncryptedAppKey) {
        if (target.zkMasterKeyEncryptedAppKey) throw refusal('argumentError');
        target.zkMasterKeyEncryptedAppKey = request.zkMasterKeyEncryptedAppKey;
      }
      if (request.zkAppKeyEncryptedSigningPrivateKey) {
        if (!target.maySignDocuments || !server.signingKey) throw refusal('argumentError');
        if (!target.zkMasterKeyEncryptedAppKey) throw refusal('zkAppKeyMissing');
        target.zkAppKeyEncryptedSigningPrivateKey = request.zkAppKeyEncryptedSigningPrivateKey;
      }
    },

    sentTo: (url: string) => server.sent.filter((request) => request.url === url),
    /** The apps sent a copy of the signing key, in the order sent. */
    appsSentACopy: () =>
      (server.sentTo(APP_KEYS_ROUTE).map((request) => request.body) as ZkAppKeysRequest[])
        .filter((body) => body.zkAppKeyEncryptedSigningPrivateKey)
        .map((body) => server.apps.find((a) => a.appId === body.appId)?.appSlug),
  };

  const get = async (url: string) => {
    if (url === '/security/zk') {
      server.statusReads++;
      return { data: server.status() };
    }
    if (url === '/security/zk/session-key')
      return { data: { sessionKey64: uint8ArrayToBase64(new Uint8Array(16).fill(7)) } };
    if (url === APP_KEYS_ROUTE) {
      const list: ZkAppKeys[] = server.apps.map((a) => ({
        appId: a.appId,
        appSlug: a.appSlug,
        zkMasterKeyEncryptedAppKey: a.zkMasterKeyEncryptedAppKey ?? null,
        drives: [],
        maySignDocuments: a.maySignDocuments,
        hasSigningKeyCopy: !!a.zkAppKeyEncryptedSigningPrivateKey,
      }));
      return { data: list };
    }
    return { data: [] };
  };

  const post = async (url: string, body: unknown) => {
    server.sent.push({ url, body });
    if (url === '/security/zk/keys') server.keys = body as ZkKeysRequest;
    if (url === SIGNING_KEY_ROUTE) {
      server.beforeSigningKeyIsStored?.();
      server.storeSigningKey(body as ZkSigningKeyRequest);
    }
    if (url === APP_KEYS_ROUTE) server.saveAppKeys(body as ZkAppKeysRequest);
    return { data: {} };
  };

  const client = { createAxiosClient: () => ({ get, post }) } as unknown as DotYouClient;
  return { server, client };
};

/** An identity that has made its zero-knowledge keys, and its zero-knowledge master key. */
const identityWithKeys = async (apps: ServerApp[] = []) => {
  const keys = await makeZkKeys(PASSWORD);
  return { ...makeServer(keys.request, apps), masterKey: keys.masterKey };
};

const ECDSA_P384 = { name: 'ECDSA', namedCurve: 'P-384' };

/** Whether `privateKeyPkcs8` and `publicKeyJwk` are the two halves of one ECDSA P-384 pair. */
const isOnePair = async (privateKeyPkcs8: Uint8Array, publicKeyJwk: string) => {
  const text = new Uint8Array([1, 2, 3]);
  const sign = { name: 'ECDSA', hash: 'SHA-384' };
  const privateKey = await crypto.subtle.importKey('pkcs8', privateKeyPkcs8, ECDSA_P384, false, ['sign']);
  const publicKey = await crypto.subtle.importKey('jwk', JSON.parse(publicKeyJwk), ECDSA_P384, false, ['verify']);
  return crypto.subtle.verify(sign, publicKey, await crypto.subtle.sign(sign, privateKey, text), text);
};

/** The identity's signing private key, opened as only the owner's browser can. */
const signingPrivateKey = (signingKey: ZkSigningKeyRequest | undefined, masterKey: Uint8Array) =>
  zkOpen(signingKey?.zkMasterKeyEncryptedSigningPrivateKey as string, masterKey);

/** An app's copy of the signing private key, opened as its devices do: with the app's key. */
const openAppCopy = async (target: ServerApp, masterKey: Uint8Array) =>
  zkOpen(
    target.zkAppKeyEncryptedSigningPrivateKey as string,
    await zkOpen(target.zkMasterKeyEncryptedAppKey as string, masterKey)
  );

describe('the signing key at owner login', () => {
  it('is made by a login that finds none, and stored locked by the zero-knowledge master key', async () => {
    const { server, client, masterKey } = await identityWithKeys();

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.sentTo(SIGNING_KEY_ROUTE)).toHaveLength(1);
    expect(Object.keys(JSON.parse(server.signingKey!.signingPublicKeyJwk)).sort()).toEqual(['crv', 'kty', 'x', 'y']);
    expect(
      await isOnePair(await signingPrivateKey(server.signingKey, masterKey), server.signingKey!.signingPublicKeyJwk)
    ).toBe(true);
    expect(server.signingKey!.zkMasterKeyEncryptedSigningPrivateKey.length).toBeLessThanOrEqual(1024);
  });

  it("is made by a new identity's first login, after the keys that lock it", async () => {
    const { server, client } = makeServer(undefined);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    const urls = server.sent.map((request) => request.url);
    expect(urls.indexOf('/security/zk/keys')).toBeGreaterThanOrEqual(0);
    expect(urls.indexOf(SIGNING_KEY_ROUTE)).toBeGreaterThan(urls.indexOf('/security/zk/keys'));
    const masterKey = await openZkMasterKey(PASSWORD, server.status());
    expect(
      await isOnePair(await signingPrivateKey(server.signingKey, masterKey), server.signingKey!.signingPublicKeyJwk)
    ).toBe(true);
  });

  it('is left as it is by a login that finds one', async () => {
    const { server, client, masterKey } = await identityWithKeys();
    const existing = await makeSigningKey(masterKey);
    server.storeSigningKey(existing);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.sentTo(SIGNING_KEY_ROUTE)).toEqual([]);
    expect(server.signingKey).toEqual(existing);
  });

  it("is the other login's when that one stored its key first, and the apps get copies of that key", async () => {
    const signer = app(1, 'signer');
    const { server, client, masterKey } = await identityWithKeys([signer]);
    const theirs = await makeSigningKey(masterKey);
    server.beforeSigningKeyIsStored = () => {
      server.beforeSigningKeyIsStored = undefined;
      server.storeSigningKey(theirs);
    };
    const warn = vi.spyOn(console, 'warn');

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.sentTo(SIGNING_KEY_ROUTE)).toHaveLength(1);
    expect(server.signingKey).toEqual(theirs);
    expect(await openAppCopy(signer, masterKey)).toEqual(await signingPrivateKey(theirs, masterKey));
    expect(warn.mock.calls).toEqual([]);
  });

  it('gives each app that may sign and has no copy its copy, once the key is stored, and no other app', async () => {
    const [newApp, withKey, hasCopy, reader] = [
      app(1, 'new-app'),
      app(2, 'with-key'),
      app(3, 'has-copy', { zkAppKeyEncryptedSigningPrivateKey: 'its copy' }),
      app(4, 'reader', { maySignDocuments: false }),
    ];
    const { server, client, masterKey } = await identityWithKeys([newApp, withKey, hasCopy, reader]);
    const appKey = getRandom16ByteArray();
    withKey.zkMasterKeyEncryptedAppKey = await zkLock(appKey, masterKey);
    hasCopy.zkMasterKeyEncryptedAppKey = await zkLock(getRandom16ByteArray(), masterKey);
    // The identity has its key already: a new one would have removed the copy the third app has
    server.storeSigningKey(await makeSigningKey(masterKey));
    hasCopy.zkAppKeyEncryptedSigningPrivateKey = 'its copy';

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.appsSentACopy()).toEqual(['new-app', 'with-key']);
    const privateKey = await signingPrivateKey(server.signingKey, masterKey);
    expect(await openAppCopy(newApp, masterKey)).toEqual(privateKey);
    expect(await zkOpen(withKey.zkAppKeyEncryptedSigningPrivateKey as string, appKey)).toEqual(privateKey);
    // An app's key is sent only for the app that had none
    expect(
      (server.sentTo(APP_KEYS_ROUTE).map((r) => r.body) as ZkAppKeysRequest[]).map((body) => [
        body.appId,
        !!body.zkMasterKeyEncryptedAppKey,
      ])
    ).toEqual([
      [newApp.appId, true],
      [withKey.appId, false],
    ]);
    expect(hasCopy.zkAppKeyEncryptedSigningPrivateKey).toBe('its copy');
    expect(reader.zkAppKeyEncryptedSigningPrivateKey).toBeUndefined();
  });

  it('stores the key before any app is sent its copy', async () => {
    const signer = app(1, 'signer');
    const { server, client, masterKey } = await identityWithKeys([signer]);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    const urls = server.sent.map((request) => request.url);
    expect(urls.filter((url) => url === SIGNING_KEY_ROUTE || url === APP_KEYS_ROUTE)).toEqual([
      SIGNING_KEY_ROUTE,
      APP_KEYS_ROUTE,
    ]);
    expect(await openAppCopy(signer, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
  });

  it('that could not be stored fails nothing else, and the next login makes it and gives the copies', async () => {
    const signer = app(1, 'signer');
    const { server, client, masterKey } = await identityWithKeys([signer]);
    const down = new Error('500');
    server.beforeSigningKeyIsStored = () => {
      server.beforeSigningKeyIsStored = undefined;
      throw down;
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(warn).toHaveBeenCalledWith(expect.any(String), down);
    expect(server.signingKey).toBeUndefined();
    expect(server.appsSentACopy()).toEqual([]);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(await openAppCopy(signer, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
  });

  it('that this master key cannot open (a reset forgot the key that locked it) is not replaced, and gives no copies', async () => {
    const signer = app(1, 'signer');
    const { server, client } = await identityWithKeys([signer]);
    const lost = await makeSigningKey(getRandom16ByteArray());
    server.storeSigningKey(lost);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.sentTo(SIGNING_KEY_ROUTE)).toEqual([]);
    expect(server.signingKey).toEqual(lost);
    expect(server.appsSentACopy()).toEqual([]);
  });

  it('signs nothing, and keeps the opened private key nowhere', async () => {
    const signer = app(1, 'signer');
    const { server, client, masterKey } = await identityWithKeys([signer]);
    const sign = vi.spyOn(crypto.subtle, 'sign');

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(sign.mock.calls).toEqual([]);
    sign.mockRestore();
    // The session keeps the zero-knowledge master key, locked, and nothing of the signing key
    expect([...storage.keys()]).toEqual(['zk']);
    const opened = uint8ArrayToBase64(await signingPrivateKey(server.signingKey, masterKey));
    expect(signer.zkAppKeyEncryptedSigningPrivateKey).toBeDefined();
    expect(JSON.stringify(server.sent)).not.toContain(opened);
  });
});

describe("an app's copy when the owner grants it the permission to sign", () => {
  it('goes to the app named, with the key the identity has, and to no other app', async () => {
    const [granted, other] = [app(1, 'granted'), app(2, 'other')];
    const { server, client, masterKey } = await identityWithKeys([granted, other]);
    server.storeSigningKey(await makeSigningKey(masterKey));

    await backfillAppKeys(client, masterKey, granted.appId);

    expect(server.appsSentACopy()).toEqual(['granted']);
    expect(await openAppCopy(granted, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
    expect(other.zkAppKeyEncryptedSigningPrivateKey).toBeUndefined();
  });

  it('is not sent again once the app has it', async () => {
    const granted = app(1, 'granted');
    const { server, client, masterKey } = await identityWithKeys([granted]);
    server.storeSigningKey(await makeSigningKey(masterKey));
    await backfillAppKeys(client, masterKey, granted.appId);

    await backfillAppKeys(client, masterKey, granted.appId);

    expect(server.appsSentACopy()).toEqual(['granted']);
  });

  it('waits for the next login while the identity has no signing key', async () => {
    const granted = app(1, 'granted');
    const { server, client, masterKey } = await identityWithKeys([granted]);

    await backfillAppKeys(client, masterKey, granted.appId);

    expect(server.sentTo(APP_KEYS_ROUTE)).toEqual([]);
  });

  it('is nothing the console sends for an app whose permission was taken away: saving the permissions was enough', async () => {
    // As the server leaves the app once its permissions are saved without the permission to sign: no copy
    const removed = app(1, 'removed', { maySignDocuments: false });
    const { server, client, masterKey } = await identityWithKeys([removed]);
    server.storeSigningKey(await makeSigningKey(masterKey));

    await backfillAppKeys(client, masterKey, removed.appId);

    expect(server.sent).toEqual([]);
    expect(server.statusReads).toBe(0);
  });
});
