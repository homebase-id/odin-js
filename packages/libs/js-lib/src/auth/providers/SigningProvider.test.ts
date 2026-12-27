import axios, { AxiosError } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ApiType, DotYouClient } from '../../core/DotYouClient';
import { saveZkAppKey, setZkKeyStorage } from '../../core/DriveData/SecurityHelpers';
import {
  base64ToUint8Array,
  getRandom16ByteArray,
  stringToUint8Array,
} from '../../helpers/DataUtil';
import { getAppSigningKey, getPublicSigningKey, signEs384, verifyEs384 } from './SigningProvider';
import { makeAppKeyBackfill, makeSigningKey, zkOpen } from './ZeroKnowledgeKeys';

const ECDSA_P384 = { name: 'ECDSA', namedCurve: 'P-384' };

const makePair = async (algorithm: EcKeyGenParams = ECDSA_P384) => {
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  return {
    privateKey: pair.privateKey,
    publicKeyJwk: await crypto.subtle.exportKey('jwk', pair.publicKey),
  };
};

const data = stringToUint8Array('We agree to the sale of the boat.');

const withChangedByte = (bytes: Uint8Array, index: number) => {
  const changed = bytes.slice();
  changed[index] ^= 1;
  return changed;
};

// signEs384 and verifyEs384

test('a signature is the raw 96 bytes, and its key verifies it, as a JWK object or as its text', async () => {
  const { privateKey, publicKeyJwk } = await makePair();

  const signature = await signEs384(privateKey, data);

  expect(signature).toBeInstanceOf(Uint8Array);
  expect(signature.length).toBe(96);
  expect(await verifyEs384(publicKeyJwk, signature, data)).toBe(true);
  expect(await verifyEs384(JSON.stringify(publicKeyJwk), signature, data)).toBe(true);

  // Not only by this file's own verify: Web Crypto's ES384 takes it too
  const publicKey = await crypto.subtle.importKey('jwk', publicKeyJwk, ECDSA_P384, false, [
    'verify',
  ]);
  expect(
    await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-384' }, publicKey, signature, data)
  ).toBe(true);
});

test('a changed byte in the data or in the signature does not verify, nor does another key', async () => {
  const { privateKey, publicKeyJwk } = await makePair();
  const signature = await signEs384(privateKey, data);

  expect(await verifyEs384(publicKeyJwk, signature, withChangedByte(data, 0))).toBe(false);
  expect(await verifyEs384(publicKeyJwk, signature, withChangedByte(data, data.length - 1))).toBe(
    false
  );
  expect(await verifyEs384(publicKeyJwk, withChangedByte(signature, 0), data)).toBe(false);
  expect(await verifyEs384(publicKeyJwk, withChangedByte(signature, 95), data)).toBe(false);
  expect(await verifyEs384((await makePair()).publicKeyJwk, signature, data)).toBe(false);
});

test('a signature of the wrong shape is false, not a throw', async () => {
  const { privateKey, publicKeyJwk } = await makePair();
  const signature = await signEs384(privateKey, data);

  // The DER form of the same signature, as most server libraries make it: a sequence of the two numbers
  const derNumber = (number: Uint8Array) => {
    const start = number.findIndex((byte) => byte !== 0);
    const trimmed = number.slice(start);
    const bytes = trimmed[0] & 0x80 ? [0, ...trimmed] : [...trimmed];
    return [0x02, bytes.length, ...bytes];
  };
  const numbers = [...derNumber(signature.slice(0, 48)), ...derNumber(signature.slice(48))];
  const der = new Uint8Array([0x30, numbers.length, ...numbers]);

  for (const wrong of [new Uint8Array(), signature.slice(0, 95), new Uint8Array(97), der])
    expect([wrong.length, await verifyEs384(publicKeyJwk, wrong, data)]).toEqual([
      wrong.length,
      false,
    ]);
});

test('a key of the wrong shape is false, not a throw', async () => {
  const { privateKey, publicKeyJwk } = await makePair();
  const signature = await signEs384(privateKey, data);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', privateKey);
  const onP256 = await makePair({ name: 'ECDSA', namedCurve: 'P-256' });

  const wrongKeys: Record<string, string | JsonWebKey> = {
    'not JSON': 'not a key',
    'JSON that is no object': '"text"',
    'an empty object': {},
    'on another curve': onP256.publicKeyJwk,
    'the private key': privateKeyJwk,
    'no y': { ...publicKeyJwk, y: undefined },
    'a short x': { ...publicKeyJwk, x: publicKeyJwk.x?.slice(0, 60) },
    'a point off the curve': { ...publicKeyJwk, y: publicKeyJwk.x },
    'no key at all': null as unknown as JsonWebKey,
  };

  for (const [name, wrongKey] of Object.entries(wrongKeys))
    expect([name, await verifyEs384(wrongKey, signature, data)]).toEqual([name, false]);
});

test('a signature made by the C# library verifies', async () => {
  // From odin-core src/apps/Odin.Signatures/vectors: signatures[0] of walkthrough.json (its bytesToSign and
  // signature), signed by odin.valhalla.com, whose key is the first of keys.json
  const publicKeyJwk =
    '{"kty":"EC","crv":"P-384","x":"Uw_TyH9GnY1KOIdirFTIrdOihpuwB_JgWsOBLHCtGr8_unOkg_gm6DkYFBmME0Dj","y":"jUj4rgQ3vrjJxoxWys9k8ViaY1quxIB-Si8b_ZSviKhOnQDZi7tmucrAaffuCbVa"}';
  const bytesToSign = stringToUint8Array(
    '{"DataHash":"IeA8hHc4khfpPAMkFEQdQz+ZOLq972gwAcMvocLXWhU=","DataHashAlgorithm":"SHA-256","Identity":"odin.valhalla.com","PublicKeyJwkBase64Url":"eyJrdHkiOiJFQyIsImNydiI6IlAtMzg0IiwieCI6IlV3X1R5SDlHblkxS09JZGlyRlRJcmRPaWhwdXdCX0pnV3NPQkxIQ3RHcjhfdW5Pa2dfZ202RGtZRkJtTUUwRGoiLCJ5IjoialVqNHJnUTN2cmpKeG94V3lzOWs4VmlhWTFxdXhJQi1TaThiX1pTdmlLaE9uUURaaTd0bXVjckFhZmZ1Q2JWYSJ9","Role":"seller","SignatureAlgorithm":"ES384","TimeStamp":"2026-12-26T14:17:02Z","Version":1}'
  );
  const signature = base64ToUint8Array(
    'bRW4JlTBXWbh/XQ6gEH9f3v//yJohoX/W8X/ydl9NYABL9UQz2Zem2Mg9TvRSTeV0C8O3/iP1RVGajcxiIaICySA2QYNmGn9ei8WYYux+MRVX6igXOVXZrtz858gxsw0'
  );

  expect(signature.length).toBe(96);
  expect(await verifyEs384(publicKeyJwk, signature, bytesToSign)).toBe(true);
  expect(await verifyEs384(publicKeyJwk, signature, withChangedByte(bytesToSign, 12))).toBe(false);
});

// getAppSigningKey

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  setZkKeyStorage({
    get: async (name) => stored.get(name),
    set: async (name, value) => void stored.set(name, value),
    remove: async (name) => void stored.delete(name),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** An app's client whose `GET /auth/context` answers this permission context. */
const appWithContext = (permissionContext: Record<string, unknown>) => {
  const dotYouClient = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({
    get: async (url: string) => {
      expect(url).toBe('/auth/context');
      return {
        data: { caller: {}, permissionContext: { permissionGroups: [], ...permissionContext } },
      };
    },
  } as unknown as ReturnType<DotYouClient['createAxiosClient']>);
  return dotYouClient;
};

/** The identity's signing key and an app's copy of it, both made as the owner console makes them. */
const makeSigningKeyWithAppCopy = async () => {
  const masterKey = getRandom16ByteArray();
  const signingKey = await makeSigningKey(masterKey);
  const backfill = await makeAppKeyBackfill(
    {
      appId: '2d781401-3804-4b57-b4aa-d8e4e2ef39f4',
      appSlug: 'signing',
      zkMasterKeyEncryptedAppKey: null,
      drives: [],
      maySignDocuments: true,
      hasSigningKeyCopy: false,
    },
    masterKey,
    await zkOpen(signingKey.zkMasterKeyEncryptedSigningPrivateKey, masterKey)
  );

  return {
    appKey: backfill.appKey,
    publicKeyJwk: signingKey.signingPublicKeyJwk,
    zkAppKeyEncryptedSigningPrivateKey: backfill.request
      ?.zkAppKeyEncryptedSigningPrivateKey as string,
  };
};

test("the app's copy opens with its zero-knowledge key into a key that signs and can't be exported", async () => {
  const { appKey, publicKeyJwk, zkAppKeyEncryptedSigningPrivateKey } =
    await makeSigningKeyWithAppCopy();
  await saveZkAppKey(appKey);

  const signingKey = await getAppSigningKey(appWithContext({ zkAppKeyEncryptedSigningPrivateKey }));

  expect(signingKey).toBeDefined();
  const signature = await signEs384(signingKey as CryptoKey, data);
  expect(await verifyEs384(publicKeyJwk, signature, data)).toBe(true);

  expect([signingKey?.type, signingKey?.extractable, signingKey?.usages]).toEqual([
    'private',
    false,
    ['sign'],
  ]);
  await expect(crypto.subtle.exportKey('pkcs8', signingKey as CryptoKey)).rejects.toThrow();
  await expect(crypto.subtle.exportKey('jwk', signingKey as CryptoKey)).rejects.toThrow();
});

test('an app with no copy in its context has no signing key', async () => {
  await saveZkAppKey(getRandom16ByteArray());

  expect(await getAppSigningKey(appWithContext({}))).toBeUndefined();
  expect(
    await getAppSigningKey(appWithContext({ zkAppKeyEncryptedSigningPrivateKey: null }))
  ).toBeUndefined();
});

test('a copy with no zero-knowledge app key on the device throws, saying so', async () => {
  const { zkAppKeyEncryptedSigningPrivateKey } = await makeSigningKeyWithAppCopy();

  await expect(
    getAppSigningKey(appWithContext({ zkAppKeyEncryptedSigningPrivateKey }))
  ).rejects.toThrow(/holds no zero-knowledge app key/);
});

test('a copy the zero-knowledge app key does not open throws, saying so', async () => {
  const { zkAppKeyEncryptedSigningPrivateKey } = await makeSigningKeyWithAppCopy();
  await saveZkAppKey(getRandom16ByteArray());

  await expect(
    getAppSigningKey(appWithContext({ zkAppKeyEncryptedSigningPrivateKey }))
  ).rejects.toThrow(/does not open/);
});

// getPublicSigningKey

const jwk =
  '{"kty":"EC","crv":"P-384","x":"Uw_TyH9GnY1KOIdirFTIrdOihpuwB_JgWsOBLHCtGr8_unOkg_gm6DkYFBmME0Dj","y":"jUj4rgQ3vrjJxoxWys9k8ViaY1quxIB-Si8b_ZSviKhOnQDZi7tmucrAaffuCbVa"}';

const answering = (status: number) =>
  new AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      status,
    } as AxiosError['response']
  );

test("an identity's public signing key is the JWK of its public V2 route, asked without credentials", async () => {
  const get = vi
    .spyOn(axios, 'get')
    .mockResolvedValue({ status: 200, data: { publicKey: 'MIIB', crc32: 1, publicKeyJwk: jwk } });

  expect(await getPublicSigningKey('frodo.dotyou.cloud')).toBe(jwk);
  expect(get.mock.calls).toEqual([
    ['https://frodo.dotyou.cloud/api/v2/public/keys/signing', { withCredentials: false }],
  ]);
});

test('an identity with no signing key (404) has none; any other failure is thrown', async () => {
  const get = vi.spyOn(axios, 'get').mockRejectedValue(answering(404));
  expect(await getPublicSigningKey('frodo.dotyou.cloud')).toBeUndefined();

  get.mockRejectedValue(answering(500));
  await expect(getPublicSigningKey('frodo.dotyou.cloud')).rejects.toThrow(/status code 500/);

  get.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'));
  await expect(getPublicSigningKey('frodo.dotyou.cloud')).rejects.toThrow(/Network Error/);
});
