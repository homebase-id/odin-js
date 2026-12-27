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
import { ECDSA_P384 } from './EcdsaP384';
import { makeAppKeyBackfill, makeSigningKey, zkOpen } from './ZeroKnowledgeKeys';

// odin.valhalla.com's key, the first of odin-core src/apps/Odin.Signatures/vectors/keys.json
const VECTOR_KEY_JWK =
  '{"kty":"EC","crv":"P-384","x":"Uw_TyH9GnY1KOIdirFTIrdOihpuwB_JgWsOBLHCtGr8_unOkg_gm6DkYFBmME0Dj","y":"jUj4rgQ3vrjJxoxWys9k8ViaY1quxIB-Si8b_ZSviKhOnQDZi7tmucrAaffuCbVa"}';

const makePair = async (algorithm: EcKeyGenParams = ECDSA_P384) => {
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwk, publicKeyJwk: JSON.stringify(jwk) };
};

const data = stringToUint8Array('We agree to the sale of the boat.');

const withChangedByte = (bytes: Uint8Array, index: number) => {
  const changed = bytes.slice();
  changed[index] ^= 1;
  return changed;
};

test('a signature is the raw 96 bytes, and its key verifies it', async () => {
  const { privateKey, jwk, publicKeyJwk } = await makePair();

  const signature = await signEs384(privateKey, data);

  expect(signature).toBeInstanceOf(Uint8Array);
  expect(signature.length).toBe(96);
  expect(await verifyEs384(publicKeyJwk, signature, data)).toBe(true);

  // Not only by this file's own verify: Web Crypto's ES384 takes it too
  const publicKey = await crypto.subtle.importKey('jwk', jwk, ECDSA_P384, false, ['verify']);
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

  for (const wrong of [new Uint8Array(), signature.slice(0, 95), new Uint8Array(97)])
    expect([wrong.length, await verifyEs384(publicKeyJwk, wrong, data)]).toEqual([
      wrong.length,
      false,
    ]);
});

test('a key counts by its four members, whatever else its JWK says', async () => {
  const { privateKey, jwk } = await makePair();
  const signature = await signEs384(privateKey, data);

  const sameKey: Record<string, JsonWebKey> = {
    'as a browser exports it': jwk,
    'the four members alone': { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
    'with members that say it is another kind of key': {
      ...jwk,
      alg: 'ECDH-ES',
      use: 'enc',
      key_ops: ['deriveBits'],
    },
  };

  for (const [name, key] of Object.entries(sameKey))
    expect([name, await verifyEs384(JSON.stringify(key), signature, data)]).toEqual([name, true]);
});

test('a key of the wrong shape is false, not a throw', async () => {
  const { privateKey, jwk } = await makePair();
  const signature = await signEs384(privateKey, data);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', privateKey);
  const onP256 = await makePair({ name: 'ECDSA', namedCurve: 'P-256' });

  const wrongKeys: Record<string, string> = {
    'not JSON': 'not a key',
    'JSON that is no object': '"text"',
    'JSON null': 'null',
    'an empty object': '{}',
    'on another curve': onP256.publicKeyJwk,
    'the private key': JSON.stringify(privateKeyJwk),
    'no y': JSON.stringify({ ...jwk, y: undefined }),
    'a short x': JSON.stringify({ ...jwk, x: jwk.x?.slice(0, 60) }),
    'a point off the curve': JSON.stringify({ ...jwk, y: jwk.x }),
  };

  for (const [name, wrongKey] of Object.entries(wrongKeys))
    expect([name, await verifyEs384(wrongKey, signature, data)]).toEqual([name, false]);
});

test('a signature made by the C# library verifies', async () => {
  // signatures[0] of the vectors' walkthrough.json: its bytesToSign and signature
  const publicKeyJwk = VECTOR_KEY_JWK;
  const bytesToSign = stringToUint8Array(
    '{"DataHash":"IeA8hHc4khfpPAMkFEQdQz+ZOLq972gwAcMvocLXWhU=","DataHashAlgorithm":"SHA-256","Identity":"odin.valhalla.com","PublicKeyJwkBase64Url":"eyJrdHkiOiJFQyIsImNydiI6IlAtMzg0IiwieCI6IlV3X1R5SDlHblkxS09JZGlyRlRJcmRPaWhwdXdCX0pnV3NPQkxIQ3RHcjhfdW5Pa2dfZ202RGtZRkJtTUUwRGoiLCJ5IjoialVqNHJnUTN2cmpKeG94V3lzOWs4VmlhWTFxdXhJQi1TaThiX1pTdmlLaE9uUURaaTd0bXVjckFhZmZ1Q2JWYSJ9","Role":"seller","SignatureAlgorithm":"ES384","TimeStamp":"2026-12-26T14:17:02Z","Version":1}'
  );
  const signature = base64ToUint8Array(
    'bRW4JlTBXWbh/XQ6gEH9f3v//yJohoX/W8X/ydl9NYABL9UQz2Zem2Mg9TvRSTeV0C8O3/iP1RVGajcxiIaICySA2QYNmGn9ei8WYYux+MRVX6igXOVXZrtz858gxsw0'
  );

  expect(signature.length).toBe(96);
  expect(await verifyEs384(publicKeyJwk, signature, bytesToSign)).toBe(true);
  expect(await verifyEs384(publicKeyJwk, signature, withChangedByte(bytesToSign, 12))).toBe(false);

  // The same key in spellings some runtimes take and the C# reader refuses
  const key = JSON.parse(VECTOR_KEY_JWK);
  const otherSpellings: Record<string, string> = {
    'the standard alphabet': key.x.replaceAll('_', '/'),
    padding: key.x + '=',
    'a trailing newline': key.x + '\n',
    'a space inside': key.x.slice(0, 10) + ' ' + key.x.slice(10),
  };
  for (const [name, x] of Object.entries(otherSpellings))
    expect([name, await verifyEs384(JSON.stringify({ ...key, x }), signature, bytesToSign)]).toEqual([name, false]);
});

test('signEs384 refuses a key on another curve', async () => {
  const onP256 = await makePair({ name: 'ECDSA', namedCurve: 'P-256' });
  await expect(signEs384(onP256.privateKey, data)).rejects.toThrow('P-384');
});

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
  const { privateKey, publicKeyJwk: ownPublicKeyJwk } = signingKey!;
  const signature = await signEs384(privateKey, data);
  expect(await verifyEs384(publicKeyJwk, signature, data)).toBe(true);
  // The public half it names is this key's own, in its four members: what the identity published for it
  expect(JSON.parse(ownPublicKeyJwk)).toEqual(JSON.parse(publicKeyJwk));
  expect(await verifyEs384(ownPublicKeyJwk, signature, data)).toBe(true);

  expect([privateKey.type, privateKey.extractable, privateKey.usages]).toEqual(['private', false, ['sign']]);
  await expect(crypto.subtle.exportKey('pkcs8', privateKey)).rejects.toThrow();
});

test('an app with no copy in its context has no signing key', async () => {
  await saveZkAppKey(getRandom16ByteArray());

  expect(await getAppSigningKey(appWithContext({}))).toBeUndefined();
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

const answering = (status: number, data?: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', undefined, undefined, {
    status,
    data,
  } as AxiosError['response']);

// The function asks through an axios instance of its own
const answeringWith = (get: ReturnType<typeof vi.fn>) =>
  vi.spyOn(axios, 'create').mockReturnValue({ get } as unknown as ReturnType<typeof axios.create>);

const URL = 'https://frodo.dotyou.cloud/api/v2/public/keys/signing';

test("an identity's public signing key is the JWK of its public V2 route, asked without credentials", async () => {
  const get = vi.fn().mockResolvedValue({ status: 200, data: { publicKey: 'MIIB', crc32: 1, publicKeyJwk: VECTOR_KEY_JWK } });
  const create = answeringWith(get);

  expect(await getPublicSigningKey('frodo.dotyou.cloud')).toBe(VECTOR_KEY_JWK);
  expect(create.mock.calls).toEqual([[{ withCredentials: false, timeout: 10_000 }]]);
  expect(get.mock.calls).toEqual([[URL]]);
});

test('an identity with no signing key (its own 404) has none; any other failure is thrown', async () => {
  const get = vi.fn().mockRejectedValue(answering(404, { status: 404, errorCode: 'noErrorCode' }));
  answeringWith(get);
  expect(await getPublicSigningKey('frodo.dotyou.cloud')).toBeUndefined();

  get.mockRejectedValue(answering(500));
  await expect(getPublicSigningKey('frodo.dotyou.cloud')).rejects.toThrow(/status code 500/);

  get.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'));
  await expect(getPublicSigningKey('frodo.dotyou.cloud')).rejects.toThrow(/Network Error/);
});

test('an answer that is not an identity\'s is thrown, not read as "no signing key"', async () => {
  const get = vi.fn();
  answeringWith(get);
  const notAnIdentity = 'did not answer as a Homebase identity';

  get.mockResolvedValue({ status: 200, data: '<!doctype html><html></html>' });
  await expect(getPublicSigningKey('example.com')).rejects.toThrow(notAnIdentity);

  get.mockResolvedValue({ status: 200, data: { publicKeyJwk: '' } });
  await expect(getPublicSigningKey('example.com')).rejects.toThrow(notAnIdentity);

  get.mockRejectedValue(answering(404, '<html>Not Found</html>'));
  await expect(getPublicSigningKey('example.com')).rejects.toThrow(notAnIdentity);
});

test('only a domain name is asked: the name often comes from a document someone else wrote', async () => {
  const create = vi.spyOn(axios, 'create');
  const notNames = [
    '',
    'frodo',
    'frodo.dotyou.cloud#',
    '10.0.0.5:8080/x?',
    'a@frodo.dotyou.cloud',
    'frodo.dotyou.cloud/owner',
    '10.0.0.5',
    '1.1',
    '0x7f.1',
    '127.0.0.0x1',
  ];
  for (const name of notNames) await expect(getPublicSigningKey(name)).rejects.toThrow('Not a domain name');
  await expect(getPublicSigningKey('a'.repeat(5000))).rejects.toThrow(/^Not a domain name: a{60}$/);
  expect(create).not.toHaveBeenCalled();
});
