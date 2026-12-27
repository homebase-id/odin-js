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
import { AppPermissionType } from '@homebase-id/js-lib/network';
import { WrongPasswordError, backfillAppKeys, ensureZeroKnowledgeKeys } from './ZeroKnowledgeProvider';
import { extendAppPermissions, installApp, updateAppPermissions } from '../../hooks/apps/useApp';
import type { AppRegistrationRequest } from '../app/AppManagementProviderTypes';

// The browser's real keys against a server that, like the real one, stores what it is given and opens nothing.

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ OWNER_ZK_MASTER_KEY: 'zk', t: (text: string) => text }));

vi.mock('@homebase-id/js-lib/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/core')>()),
  getDrivesByType: async () => ({ results: drives }),
}));
// The identity's drives as the console lists them: none, unless a test has the Shard Recovery drive converted
let drives: unknown[] = [];
// Hooks beside the ones under test, which no test here calls
vi.mock('../../hooks/drives/useDrive', () => ({}));
vi.mock('../../hooks/apps/useApps', () => ({}));

const storage = new Map<string, string>();
vi.stubGlobal('window', {
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  },
});
beforeEach(() => {
  storage.clear();
  drives = [];
});
afterEach(() => vi.restoreAllMocks());

const PASSWORD = 'a password';
const SIGNING_KEY_ROUTE = '/security/zk/signing-key';
const CONVERSION_ROUTE = '/security/zk/convert-shard-recovery-drive';
const APP_KEYS_ROUTE = '/security/zk/app-keys';
const APP_ROUTE = 'app-management/app';
const REGISTER_ROUTE = 'app-management/register/app';
const PERMISSIONS_ROUTE = 'app-management/register/update-app-permissions';
const SIGN = { keys: [AppPermissionType.SignDocuments] };

interface PermissionsBody {
  appId: string;
  appSlug?: string;
  permissionSet?: { keys?: number[] };
}
const givesSigning = (body: PermissionsBody) => !!body.permissionSet?.keys?.includes(AppPermissionType.SignDocuments);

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

/** An identity's server: the routes the console calls, refusing what odin-core refuses. */
const makeServer = (keys: ZkKeysRequest | undefined, apps: ServerApp[] = []) => {
  const server = {
    keys,
    signingKey: undefined as ZkSigningKeyRequest | undefined,
    apps,
    sent: [] as { url: string; body: unknown }[],
    statusReads: 0,
    notSetUpYet: false,
    /** Holds a signing key that arrives until it resolves: a slow request. */
    signingKeyGate: undefined as Promise<void> | undefined,
    onConversionRefused: undefined as (() => void) | undefined,
    /** Runs when a signing key arrives, before it is looked at: another login getting there first, or a failure. */
    beforeSigningKeyIsStored: undefined as (() => void) | undefined,

    storeSigningKey: (request: ZkSigningKeyRequest) => {
      if (server.signingKey) throw refusal('zeroKnowledgeKeysAlreadySet');
      server.signingKey = request;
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

    /** The permission to sign is saved only on an identity that has a signing key. */
    assertSigningKeyFor: (body: PermissionsBody) => {
      if (givesSigning(body) && !server.signingKey) throw refusal('argumentError');
    },

    registerApp: (body: PermissionsBody) => {
      server.assertSigningKeyFor(body);
      server.apps.push({ appId: body.appId, appSlug: body.appSlug ?? '', maySignDocuments: givesSigning(body) });
    },

    /** An app that holds the permission keeps it through any other change. */
    updatePermissions: (body: PermissionsBody) => {
      const target = server.apps.find((a) => a.appId === body.appId);
      if (!target) throw refusal('appNotRegistered');
      if (!target.maySignDocuments) server.assertSigningKeyFor(body);
      target.maySignDocuments = givesSigning(body);
    },

    registration: (appId: string) => {
      const target = server.apps.find((a) => a.appId === appId);
      return target && { appId, grant: { permissionSet: { keys: target.maySignDocuments ? SIGN.keys : [] }, driveGrants: [] } };
    },

    sentTo: (url: string) => server.sent.filter((request) => request.url === url),
    /** What was sent to be saved, in the order sent: every request but the read of an app. */
    saves: () => server.sent.map((request) => request.url).filter((url) => url !== APP_ROUTE),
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
    // A new identity's first login comes before its setup, which makes the drive
    if (url === CONVERSION_ROUTE && server.notSetUpYet) {
      server.onConversionRefused?.();
      throw refusal('invalidDrive');
    }
    if (url === SIGNING_KEY_ROUTE) {
      await server.signingKeyGate;
      server.beforeSigningKeyIsStored?.();
      server.storeSigningKey(body as ZkSigningKeyRequest);
    }
    if (url === APP_KEYS_ROUTE) server.saveAppKeys(body as ZkAppKeysRequest);
    if (url === APP_ROUTE) return { data: server.registration((body as PermissionsBody).appId) };
    if (url === REGISTER_ROUTE) server.registerApp(body as PermissionsBody);
    if (url === PERMISSIONS_ROUTE) server.updatePermissions(body as PermissionsBody);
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
    await expect(signingPrivateKey(server.signingKey, masterKey)).resolves.toBeDefined();
  });

  it('is made by the first login of an identity that had no zero-knowledge keys, after the keys that lock it', async () => {
    const { server, client } = makeServer(undefined);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    const urls = server.sent.map((request) => request.url);
    expect(urls.indexOf('/security/zk/keys')).toBeGreaterThanOrEqual(0);
    expect(urls.indexOf(SIGNING_KEY_ROUTE)).toBeGreaterThan(urls.indexOf('/security/zk/keys'));
    const masterKey = await openZkMasterKey(PASSWORD, server.status());
    await expect(signingPrivateKey(server.signingKey, masterKey)).resolves.toBeDefined();
  });

  it("is made by a new identity's first login though the identity is not set up yet: the server refuses a later step of that login", async () => {
    const { server, client } = makeServer(undefined);
    server.notSetUpYet = true;

    await ensureZeroKnowledgeKeys(client, PASSWORD).catch(() => undefined);

    expect(server.sentTo(CONVERSION_ROUTE)).toHaveLength(1);
    const urls = server.sent.map((request) => request.url);
    expect(urls.indexOf('/security/zk/keys')).toBeGreaterThanOrEqual(0);
    expect(urls.indexOf(SIGNING_KEY_ROUTE)).toBeGreaterThan(urls.indexOf('/security/zk/keys'));
    const masterKey = await openZkMasterKey(PASSWORD, server.status());
    await expect(signingPrivateKey(server.signingKey, masterKey)).resolves.toBeDefined();
  });

  it('is stored before that login gives up, also when its request answers after the refusal', async () => {
    const { server, client } = makeServer(undefined);
    server.notSetUpYet = true;
    let release = () => {};
    server.signingKeyGate = new Promise<void>((resolve) => (release = resolve));
    server.onConversionRefused = () => setTimeout(release, 30);

    await ensureZeroKnowledgeKeys(client, PASSWORD).catch(() => undefined);

    expect(server.signingKey).toBeDefined();
  });

  it('is made, and given to an app that may sign, by a login whose Shard Recovery drive needs no conversion', async () => {
    const signer = app(1, 'signer');
    const { server, client, masterKey } = await identityWithKeys([signer]);
    drives = [
      {
        targetDriveInfo: { alias: '46242d0d67604b2aa683f05cd48d4aef', type: '43138ae90206480b9ff493580ca147ee' },
        zkMasterKeyEncryptedStorageKey: await zkLock(getRandom16ByteArray(), masterKey),
      },
    ];

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.sentTo(CONVERSION_ROUTE)).toEqual([]);
    expect(await openAppCopy(signer, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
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
    server.beforeSigningKeyIsStored = () => server.storeSigningKey(theirs);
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
    server.storeSigningKey(await makeSigningKey(masterKey));

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.appsSentACopy()).toEqual(['new-app', 'with-key']);
    const privateKey = await signingPrivateKey(server.signingKey, masterKey);
    expect(await openAppCopy(newApp, masterKey)).toEqual(privateKey);
    expect(await zkOpen(withKey.zkAppKeyEncryptedSigningPrivateKey as string, appKey)).toEqual(privateKey);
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

  it('that could not be stored fails nothing else, and is left to the next login', async () => {
    const signer = app(1, 'signer');
    const { server, client } = await identityWithKeys([signer]);
    const down = new Error('500');
    server.beforeSigningKeyIsStored = () => {
      throw down;
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(warn).toHaveBeenCalledWith(expect.any(String), down);
    expect(server.signingKey).toBeUndefined();
    expect(server.appsSentACopy()).toEqual([]);
  });

  it('that this master key cannot open (a reset forgot the key that locked it) is not replaced, and gives no copies', async () => {
    const signer = app(1, 'signer');
    const { server, client } = await identityWithKeys([signer]);
    const lost = await makeSigningKey(getRandom16ByteArray());
    server.storeSigningKey(lost);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(server.sentTo(SIGNING_KEY_ROUTE)).toEqual([]);
    expect(server.signingKey).toEqual(lost);
    expect(server.appsSentACopy()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('signs nothing, and keeps the opened private key nowhere', async () => {
    const signer = app(1, 'signer');
    const { server, client, masterKey } = await identityWithKeys([signer]);
    const sign = vi.spyOn(crypto.subtle, 'sign');

    await ensureZeroKnowledgeKeys(client, PASSWORD);

    expect(sign.mock.calls).toEqual([]);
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

  it('makes the signing key first when the identity has none: the session began before a login could make it', async () => {
    const granted = app(1, 'granted');
    const { server, client, masterKey } = await identityWithKeys([granted]);

    await backfillAppKeys(client, masterKey, granted.appId);

    expect(server.sentTo(SIGNING_KEY_ROUTE)).toHaveLength(1);
    expect(await openAppCopy(granted, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
  });

  it("gets the other session's key when that one stored its key first", async () => {
    const granted = app(1, 'granted');
    const { server, client, masterKey } = await identityWithKeys([granted]);
    const theirs = await makeSigningKey(masterKey);
    server.beforeSigningKeyIsStored = () => server.storeSigningKey(theirs);

    await backfillAppKeys(client, masterKey, granted.appId);

    expect(server.signingKey).toEqual(theirs);
    expect(await openAppCopy(granted, masterKey)).toEqual(await signingPrivateKey(theirs, masterKey));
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

describe('giving an app the permission to sign documents', () => {
  const reader = () => app(1, 'reader', { maySignDocuments: false });
  const toSign = (target: ServerApp) => ({ appId: target.appId, permissionSet: SIGN, drives: [] });

  it('at install makes the signing key the identity lacks before the app is registered, then gives the app its copy', async () => {
    const { server, client, masterKey } = await identityWithKeys();
    const request = { ...toSign(app(1, 'signer')), appSlug: 'signer', name: 'Signer', drives: undefined };

    await installApp(client, request as AppRegistrationRequest, PASSWORD);

    expect(server.saves()).toEqual([SIGNING_KEY_ROUTE, REGISTER_ROUTE, APP_KEYS_ROUTE]);
    expect(server.apps[0].maySignDocuments).toBe(true);
    expect(await openAppCopy(server.apps[0], masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
  });

  it('to an app that is there makes the signing key the identity lacks before the permission is saved, then gives the app its copy', async () => {
    const target = reader();
    const { server, client, masterKey } = await identityWithKeys([target]);

    await extendAppPermissions(client, toSign(target), PASSWORD);

    expect(server.saves()).toEqual([SIGNING_KEY_ROUTE, PERMISSIONS_ROUTE, APP_KEYS_ROUTE]);
    expect(target.maySignDocuments).toBe(true);
    expect(await openAppCopy(target, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
  });

  it("needs no password in a session that holds the zero-knowledge master key, and makes no second signing key", async () => {
    const target = reader();
    const { server, client, masterKey } = await identityWithKeys([target]);
    await ensureZeroKnowledgeKeys(client, PASSWORD);
    const existing = server.signingKey;
    server.sent.length = 0;

    await updateAppPermissions(client, toSign(target));

    expect(server.saves()).toEqual([PERMISSIONS_ROUTE, APP_KEYS_ROUTE]);
    expect(server.signingKey).toEqual(existing);
    expect(await openAppCopy(target, masterKey)).toEqual(await signingPrivateKey(existing, masterKey));
  });

  it("makes the signing key with the session's key when the session began before a login could make it", async () => {
    const target = reader();
    const { server, client, masterKey } = await identityWithKeys([target]);
    await ensureZeroKnowledgeKeys(client, PASSWORD);
    server.signingKey = undefined;
    server.sent.length = 0;

    await updateAppPermissions(client, toSign(target));

    expect(server.saves()).toEqual([SIGNING_KEY_ROUTE, PERMISSIONS_ROUTE, APP_KEYS_ROUTE]);
    expect(await openAppCopy(target, masterKey)).toEqual(await signingPrivateKey(server.signingKey, masterKey));
  });

  it("is not saved for an app whose key this master key cannot open: its copy could never be written", async () => {
    const target = reader();
    target.zkMasterKeyEncryptedAppKey = await zkLock(getRandom16ByteArray(), getRandom16ByteArray());
    const { server, client, masterKey } = await identityWithKeys([target]);
    server.storeSigningKey(await makeSigningKey(masterKey));

    await expect(extendAppPermissions(client, toSign(target), PASSWORD)).rejects.toThrow("This app's key cannot be opened");

    expect(server.saves()).toEqual([]);
    expect(target.maySignDocuments).toBe(false);
  });

  it("is not saved from the app page either for an app whose key the session's master key cannot open", async () => {
    const target = reader();
    target.zkMasterKeyEncryptedAppKey = await zkLock(getRandom16ByteArray(), getRandom16ByteArray());
    const { server, client } = await identityWithKeys([target]);
    await ensureZeroKnowledgeKeys(client, PASSWORD);
    server.sent.length = 0;

    await expect(updateAppPermissions(client, toSign(target))).rejects.toThrow("This app's key cannot be opened");

    expect(server.saves()).toEqual([]);
    expect(target.maySignDocuments).toBe(false);
  });

  it('is not saved while the signing key is one this master key cannot open', async () => {
    const target = reader();
    const { server, client } = await identityWithKeys([target]);
    server.storeSigningKey(await makeSigningKey(getRandom16ByteArray()));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(extendAppPermissions(client, toSign(target), PASSWORD)).rejects.toThrow('The signing key cannot be opened');

    expect(server.saves()).toEqual([]);
    expect(target.maySignDocuments).toBe(false);
  });

  it('saves nothing with a wrong password', async () => {
    const target = reader();
    const { server, client } = await identityWithKeys([target]);

    await expect(extendAppPermissions(client, toSign(target), 'not the password')).rejects.toBeInstanceOf(WrongPasswordError);

    expect(server.saves()).toEqual([]);
    expect(target.maySignDocuments).toBe(false);
  });
});
