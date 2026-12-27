import { expect, test } from 'vitest';
import { getRandom16ByteArray } from '../../helpers/DataUtil';
import {
  ZkAppKeys,
  makeAppKeyBackfill,
  makeSigningKey,
  needsSigningKeyCopy,
  zkLock,
  zkOpen,
} from './ZeroKnowledgeKeys';

// The identity's signing key (odin-core docs/owner-keys.md, "The signing key"), as the owner console makes it and
// gives an app that may sign its copy. odin-core's SigningKeyTests play the same steps against the server.

const ECDSA_P384 = { name: 'ECDSA', namedCurve: 'P-384' };
// The server's limit on a locked private half, as stored for the identity and as an app's copy
const MAX_LOCKED_PRIVATE_KEY_LENGTH = 1024;

const app = (overrides: Partial<ZkAppKeys> = {}): ZkAppKeys => ({
  appId: '2d781401-3804-4b57-b4aa-d8e4e2ef39f4',
  appSlug: 'signer',
  zkMasterKeyEncryptedAppKey: null,
  drives: [],
  maySignDocuments: true,
  hasSigningKeyCopy: false,
  ...overrides,
});

/** Whether `privateKeyPkcs8` and `publicKeyJwk` are the two halves of one ECDSA P-384 pair. */
const isOnePair = async (privateKeyPkcs8: Uint8Array, publicKeyJwk: string) => {
  const text = new Uint8Array([1, 2, 3]);
  const sign = { name: 'ECDSA', hash: 'SHA-384' };
  const privateKey = await crypto.subtle.importKey('pkcs8', privateKeyPkcs8, ECDSA_P384, false, ['sign']);
  const publicKey = await crypto.subtle.importKey('jwk', JSON.parse(publicKeyJwk), ECDSA_P384, false, ['verify']);
  return crypto.subtle.verify(sign, publicKey, await crypto.subtle.sign(sign, privateKey, text), text);
};

test('the signing key is a P-384 pair: the public half a JWK of four members, the private half locked by the zero-knowledge master key', async () => {
  const masterKey = getRandom16ByteArray();

  const request = await makeSigningKey(masterKey);

  const jwk = JSON.parse(request.signingPublicKeyJwk);
  expect(Object.keys(jwk).sort()).toEqual(['crv', 'kty', 'x', 'y']); // above all no `d`: the server refuses the private part
  expect([jwk.kty, jwk.crv]).toEqual(['EC', 'P-384']);

  const privateKeyPkcs8 = await zkOpen(request.zkMasterKeyEncryptedSigningPrivateKey, masterKey);
  expect(await isOnePair(privateKeyPkcs8, request.signingPublicKeyJwk)).toBe(true);
  await expect(zkOpen(request.zkMasterKeyEncryptedSigningPrivateKey, getRandom16ByteArray())).rejects.toThrow();
});

test('each signing key is a new one', async () => {
  const masterKey = getRandom16ByteArray();
  const [first, second] = [await makeSigningKey(masterKey), await makeSigningKey(masterKey)];

  expect(first.signingPublicKeyJwk).not.toEqual(second.signingPublicKeyJwk);
});

test('the locked private half fits what the server stores, for the identity and as an app copy', async () => {
  const masterKey = getRandom16ByteArray();
  const { zkMasterKeyEncryptedSigningPrivateKey } = await makeSigningKey(masterKey);
  const privateKeyPkcs8 = await zkOpen(zkMasterKeyEncryptedSigningPrivateKey, masterKey);
  const { request } = await makeAppKeyBackfill(app(), masterKey, privateKeyPkcs8);

  expect(zkMasterKeyEncryptedSigningPrivateKey.length).toBeLessThanOrEqual(MAX_LOCKED_PRIVATE_KEY_LENGTH);
  expect(request?.zkAppKeyEncryptedSigningPrivateKey?.length).toBeLessThanOrEqual(MAX_LOCKED_PRIVATE_KEY_LENGTH);
});

test('an app that may sign and has no copy gets the private half locked by its own key, and a key if it has none', async () => {
  const masterKey = getRandom16ByteArray();
  const signingKey = await makeSigningKey(masterKey);
  const privateKeyPkcs8 = await zkOpen(signingKey.zkMasterKeyEncryptedSigningPrivateKey, masterKey);

  const { appKey, request } = await makeAppKeyBackfill(app(), masterKey, privateKeyPkcs8);

  expect(await zkOpen(request!.zkMasterKeyEncryptedAppKey as string, masterKey)).toEqual(appKey);
  expect(request!.zkAppKeyEncryptedStorageKeys).toEqual({});
  const copy = await zkOpen(request!.zkAppKeyEncryptedSigningPrivateKey as string, appKey);
  expect(copy).toEqual(privateKeyPkcs8);
  expect(await isOnePair(copy, signingKey.signingPublicKeyJwk)).toBe(true);
  // Only the app's key opens it: the zero-knowledge master key opens the identity's copy, not the app's
  await expect(zkOpen(request!.zkAppKeyEncryptedSigningPrivateKey as string, masterKey)).rejects.toThrow();
});

test("an app that has its key gets the copy locked by that key, and no new key", async () => {
  const masterKey = getRandom16ByteArray();
  const appKey = getRandom16ByteArray();
  const privateKeyPkcs8 = await zkOpen(
    (await makeSigningKey(masterKey)).zkMasterKeyEncryptedSigningPrivateKey,
    masterKey
  );

  const { request } = await makeAppKeyBackfill(
    app({ zkMasterKeyEncryptedAppKey: await zkLock(appKey, masterKey) }),
    masterKey,
    privateKeyPkcs8
  );

  expect(request?.zkMasterKeyEncryptedAppKey).toBeUndefined();
  expect(await zkOpen(request!.zkAppKeyEncryptedSigningPrivateKey as string, appKey)).toEqual(privateKeyPkcs8);
});

test('no copy for an app that may not sign, for one that has its copy, or without the signing key', async () => {
  const masterKey = getRandom16ByteArray();
  const privateKeyPkcs8 = getRandom16ByteArray();
  const withKey = { zkMasterKeyEncryptedAppKey: await zkLock(getRandom16ByteArray(), masterKey) };
  const copyFor = async (keys: ZkAppKeys, signingPrivateKey?: Uint8Array) =>
    (await makeAppKeyBackfill(keys, masterKey, signingPrivateKey)).request?.zkAppKeyEncryptedSigningPrivateKey;

  expect(await copyFor(app({ maySignDocuments: false }), privateKeyPkcs8)).toBeUndefined();
  expect(await copyFor(app({ hasSigningKeyCopy: true }), privateKeyPkcs8)).toBeUndefined();
  expect(await copyFor(app())).toBeUndefined();

  // Nothing missing, nothing to save: an app with its key and its copy sends no request at all
  const complete = app({ ...withKey, hasSigningKeyCopy: true });
  expect((await makeAppKeyBackfill(complete, masterKey, privateKeyPkcs8)).request).toBeUndefined();
});

test('an app needs a copy only while it may sign and has none', () => {
  const needs = (maySignDocuments: boolean, hasSigningKeyCopy: boolean) =>
    needsSigningKeyCopy({ maySignDocuments, hasSigningKeyCopy });

  expect([needs(true, false), needs(true, true), needs(false, false), needs(false, true)]).toEqual([
    true,
    false,
    false,
    false,
  ]);
});
