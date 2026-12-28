import { afterEach, expect, test, vi } from 'vitest';
import { DotYouClient } from '../../core/DotYouClient';
import { DrivePermissionType } from '../../core/DriveData/Drive/DriveTypes';
import { gcmEncrypt } from '../../helpers/AesEncrypt';
import { base64ToUint8Array, stringToUint8Array, uint8ArrayToBase64 } from '../../helpers/DataUtil';
import {
  AppAuthorizationParams,
  finalizeAuthentication,
  getRegistrationParams,
  parseAppCircleRequest,
  parseDriveAccessRequest,
} from './AuthenticationProvider';
import { CircleGrantOn } from '../../network/circle/CircleDataTypes';
import { createEccPair, exportEccPublicKey, getEccSharedSecret } from './EccKeyProvider';
import { sealAppKeyToSignIn } from './ZeroKnowledgeKeys';

const drive = {
  alias: '9ff813aff2d61e2f9b9db189e72d1a11',
  type: '66ea8355ae4155c39b5a719166b510e3',
};

const registrationParams = async (
  appCircles?: Parameters<typeof getRegistrationParams>[13],
  zkAppKey?: boolean
) => {
  const keys = await createEccPair();
  return getRegistrationParams(
    'https://app/callback',
    'Some App',
    'b1e6a5a2-0a7b-4c3e-8f2a-1d2c3b4a5f60',
    'some-app',
    [10],
    undefined,
    [],
    undefined,
    undefined,
    keys.publicKey,
    undefined,
    'Firefox | macOS',
    undefined,
    appCircles,
    zkAppKey
  );
};

const register = async (appCircles?: Parameters<typeof getRegistrationParams>[13]) =>
  JSON.parse((await registrationParams(appCircles)).permission_request) as AppAuthorizationParams;

test('parseAppCircleRequest uses the short wire keys and sums the drive permission', () => {
  expect(
    parseAppCircleRequest({
      slug: 'sync',
      name: 'Sync',
      description: 'People I sync with',
      emoji: '🔄',
      driveGrants: [
        { ...drive, permissions: [DrivePermissionType.Read, DrivePermissionType.Write] },
      ],
      permissionKeys: [10],
      grantOn: CircleGrantOn.Review,
      id: '2942b454-2416-4f85-b378-42d5e25388ed',
    })
  ).toEqual({
    s: 'sync',
    n: 'Sync',
    d: 'People I sync with',
    e: '🔄',
    g: [{ a: drive.alias, t: drive.type, p: 3 }],
    k: [10],
    o: CircleGrantOn.Review,
    i: '2942b454-2416-4f85-b378-42d5e25388ed',
  });
});

test('a declared circle is sent as ac', async () => {
  const request = await register([{ slug: 'sync', name: 'Sync' }]);
  expect(JSON.parse(request.ac as string)).toEqual([{ s: 'sync', n: 'Sync' }]);
});

test('an app that declares no circle sends no ac', async () => {
  expect((await register()).ac).toBeUndefined();
  expect((await register([])).ac).toBeUndefined();
});

test('an app asks for its zero-knowledge key with zk_app_key=1, and only when it wants it', async () => {
  expect((await registrationParams(undefined, true)).zk_app_key).toBe('1');
  expect('zk_app_key' in (await registrationParams())).toBe(false);
  expect('zk_app_key' in (await registrationParams(undefined, false))).toBe(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// odin-core SelectiveShareKeyVectorTests' AppZkK, 0x40..0x4f
const APP_ZK_KEY = 'QEFCQ0RFRkdISUpLTE1OTw==';
const sealAppZkKey = (publicKey: string) =>
  sealAppKeyToSignIn(base64ToUint8Array(APP_ZK_KEY), publicKey);

const base64 = (text: string) => uint8ArrayToBase64(stringToUint8Array(text));

/** A sign-in against a mocked token exchange; the identity seals the app key to `public_key` as sent. */
const signIn = async (sealAppKey?: (publicKey: string) => Promise<string>) => {
  vi.stubGlobal('window', { crypto });
  const app = await createEccPair();
  const identity = await createEccPair();
  const salt = uint8ArrayToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const exchanged = new Uint8Array(
    await getEccSharedSecret(identity.privateKey, app.publicKey, salt)
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const seal = async (text: string) =>
    uint8ArrayToBase64(await gcmEncrypt(stringToUint8Array(text), iv, exchanged));
  const token = {
    base64ClientAuthTokenCipher: await seal('token'),
    base64ClientAuthTokenIv: uint8ArrayToBase64(iv),
    base64SharedSecretCipher: await seal('secret'),
    base64SharedSecretIv: uint8ArrayToBase64(iv),
    cipher: 'aes-gcm',
    zkAppKey: await sealAppKey?.(base64(await exportEccPublicKey(app.publicKey))),
  };
  vi.spyOn(DotYouClient.prototype, 'createAxiosClient').mockReturnValue({
    post: async () => ({ data: token }),
  } as unknown as ReturnType<DotYouClient['createAxiosClient']>);

  return finalizeAuthentication(
    'frodo.dotyou.cloud',
    app.privateKey,
    base64(await exportEccPublicKey(identity.publicKey)),
    salt
  );
};

test("a token with zkAppKey gives the app's zero-knowledge key, opened with the sign-in's private key", async () => {
  const result = await signIn(sealAppZkKey);
  expect(uint8ArrayToBase64(result.zkAppKey as Uint8Array)).toBe(APP_ZK_KEY);
  expect(result.clientAuthToken).toBe(base64('token'));
});

test('a token without zkAppKey signs in as before, with no zero-knowledge key', async () => {
  expect(await signIn()).toEqual({
    clientAuthToken: base64('token'),
    sharedSecret: base64('secret'),
    zkAppKey: undefined,
  });
});

test('a zkAppKey that does not open still signs in, with no zero-knowledge key', async () => {
  const anotherKey = base64(await exportEccPublicKey((await createEccPair()).publicKey));
  const result = await signIn(() => sealAppZkKey(anotherKey));
  expect(result.zkAppKey).toBeUndefined();
  expect(result.sharedSecret).toBe(base64('secret'));
});

test("an install link's drive carries block listing (be), owner-only (oo) and required payload hashes (ph)", () => {
  const entry = parseDriveAccessRequest({
    alias: 'a',
    type: 't',
    name: 'WebDrop',
    description: '',
    permissions: [DrivePermissionType.Read],
    allowAnonymousRead: true,
    driveSlug: 'webdrop',
    driveTypeSlug: 'webdrop',
    blockEnumeration: true,
    ownerOnly: false,
    requirePayloadHashes: true,
  });
  expect(entry.be).toBe(true);
  expect(entry.oo).toBe(false);
  expect(entry.ph).toBe(true);
});
