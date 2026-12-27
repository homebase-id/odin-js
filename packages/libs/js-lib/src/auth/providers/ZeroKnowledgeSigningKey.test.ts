import { expect, test } from 'vitest';
import { getRandom16ByteArray } from '../../helpers/DataUtil';
import { makeSigningKey, zkOpen } from './ZeroKnowledgeKeys';

// The identity's signing key (odin-core docs/owner-keys.md, "The signing key"), as the owner console makes it.
// odin-core's SigningKeyTests play the same steps against the server.

const ECDSA_P384 = { name: 'ECDSA', namedCurve: 'P-384' };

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
  // The server's limit on a locked private half
  expect(request.zkMasterKeyEncryptedSigningPrivateKey.length).toBeLessThanOrEqual(1024);
});
