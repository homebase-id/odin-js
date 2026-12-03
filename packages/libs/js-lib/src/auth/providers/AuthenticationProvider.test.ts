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
} from './AuthenticationProvider';
import { createEccPair, exportEccPublicKey, getEccSharedSecret } from './EccKeyProvider';
import { zkSeal } from './ZeroKnowledgeKeys';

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
    })
  ).toEqual({
    s: 'sync',
    n: 'Sync',
    d: 'People I sync with',
    e: '🔄',
    g: [{ a: drive.alias, t: drive.type, p: 3 }],
    k: [10],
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

/** The identity's side of a sign-in: the token response for this app's key pair, sealed as odin-core seals it. */
const signIn = async (sealAppKey?: (appPublicKeyJwk: string) => Promise<string>) => {
  vi.stubGlobal('window', { crypto });
  const app = await createEccPair();
  const identity = await createEccPair();
  const salt = uint8ArrayToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const appPublicKeyJwk = await exportEccPublicKey(app.publicKey);
  const exchanged = new Uint8Array(
    await getEccSharedSecret(identity.privateKey, app.publicKey, salt)
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const token = {
    base64ClientAuthTokenCipher: uint8ArrayToBase64(
      await gcmEncrypt(stringToUint8Array('token'), iv, exchanged)
    ),
    base64ClientAuthTokenIv: uint8ArrayToBase64(iv),
    base64SharedSecretCipher: uint8ArrayToBase64(
      await gcmEncrypt(stringToUint8Array('secret'), iv, exchanged)
    ),
    base64SharedSecretIv: uint8ArrayToBase64(iv),
    cipher: 'aes-gcm',
    zkAppKey: await sealAppKey?.(appPublicKeyJwk),
  };
  vi.spyOn(DotYouClient.prototype, 'createAxiosClient').mockReturnValue({
    post: async () => ({ data: token }),
  } as unknown as ReturnType<DotYouClient['createAxiosClient']>);

  return finalizeAuthentication(
    'frodo.dotyou.cloud',
    app.privateKey,
    uint8ArrayToBase64(stringToUint8Array(await exportEccPublicKey(identity.publicKey))),
    salt
  );
};

test("a token with zkAppKey gives the app's zero-knowledge key, opened with the sign-in's private key", async () => {
  const result = await signIn((jwk) => zkSeal(base64ToUint8Array(APP_ZK_KEY), jwk));
  expect(uint8ArrayToBase64(result.zkAppKey as Uint8Array)).toBe(APP_ZK_KEY);
  expect(result.clientAuthToken).toBe(uint8ArrayToBase64(stringToUint8Array('token')));
});

test('a token without zkAppKey signs in as before, with no zero-knowledge key', async () => {
  expect(await signIn()).toEqual({
    clientAuthToken: uint8ArrayToBase64(stringToUint8Array('token')),
    sharedSecret: uint8ArrayToBase64(stringToUint8Array('secret')),
    zkAppKey: undefined,
  });
});

test('a zkAppKey that does not open still signs in, with no zero-knowledge key', async () => {
  const anotherKey = await exportEccPublicKey((await createEccPair()).publicKey);
  const result = await signIn(() => zkSeal(base64ToUint8Array(APP_ZK_KEY), anotherKey));
  expect(result.zkAppKey).toBeUndefined();
  expect(result.sharedSecret).toBe(uint8ArrayToBase64(stringToUint8Array('secret')));
});
