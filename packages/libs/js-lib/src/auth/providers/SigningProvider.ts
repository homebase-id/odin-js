import axios from 'axios';
import { ApiType, DotYouClient } from '../../core/DotYouClient';
import { getZkAppKey } from '../../core/DriveData/SecurityHelpers';
import { getSecurityContext } from '../../core/SecurityData/SecurityProvider';
import { ECDSA_P384 } from './EcdsaP384';
import { zkOpen } from './ZeroKnowledgeKeys';

// Bytes in, a signature out: what the bytes are, and the format a signature is kept in, is the app's business.

const ES384 = { name: 'ECDSA', hash: 'SHA-384' };

export interface AppSigningKey {
  /** Signs (`signEs384`) and can't be exported. */
  privateKey: CryptoKey;
  /** The public half of this very key, as a JWK string: what a signature made with it names. */
  publicKeyJwk: string;
}

/** Undefined when the app has no copy (no permission to sign documents, or none made yet); throws when it has one this device can't open. */
export const getAppSigningKey = async (
  dotYouClient: DotYouClient
): Promise<AppSigningKey | undefined> => {
  const context = await getSecurityContext(dotYouClient);
  const lockedCopy = context.permissionContext.zkAppKeyEncryptedSigningPrivateKey;
  if (!lockedCopy) return undefined;

  const appKey = await getZkAppKey();
  if (!appKey)
    throw new Error(
      'This device holds no zero-knowledge app key to open the signing key with: the app must call setZkKeyStorage and sign in with zkAppKey'
    );

  const privateKeyPkcs8 = await zkOpen(lockedCopy, appKey).catch((cause) => {
    // Only a wrong key is the app key's fault
    if (cause?.name !== 'OperationError') throw cause;
    throw new Error(
      "The app's copy of the signing key does not open with this device's zero-knowledge app key",
      { cause }
    );
  });

  // The public half is read from the copy itself, not asked of the identity: after a reset the two can differ
  const exportable = await crypto.subtle.importKey('pkcs8', privateKeyPkcs8, ECDSA_P384, true, ['sign']);
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', exportable);

  return {
    privateKey: await crypto.subtle.importKey('pkcs8', privateKeyPkcs8, ECDSA_P384, false, ['sign']),
    publicKeyJwk: JSON.stringify({ kty, crv, x, y }),
  };
};

/** ES384: ECDSA on P-384 with SHA-384. The signature is raw: r then s, 48 bytes each. */
export const signEs384 = async (privateKey: CryptoKey, data: Uint8Array): Promise<Uint8Array> => {
  if ((privateKey.algorithm as EcKeyAlgorithm).namedCurve !== ECDSA_P384.namedCurve)
    throw new Error('signEs384 needs a P-384 key');
  return new Uint8Array(await crypto.subtle.sign(ES384, privateKey, data));
};

// 48 bytes as base64url, in its one spelling: no padding, no other alphabet, no whitespace
const COORDINATE = /^[A-Za-z0-9_-]{64}$/;

/** False too for a key that is no P-384 public key or carries the private part, and a signature of another shape; a format's own rules for the JWK's text are the format's to check. */
export const verifyEs384 = async (
  publicKeyJwk: string,
  signature: Uint8Array,
  data: Uint8Array
): Promise<boolean> => {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is not available here (a page not served over https?)');

  let publicKey: CryptoKey;
  try {
    // Only these four count: a browser lets `alg`, `use` or `key_ops` decide, and runtimes differ in the spellings they take
    const { kty, crv, x, y, d } = JSON.parse(publicKeyJwk);
    if (kty !== 'EC' || crv !== 'P-384' || d !== undefined) return false;
    if (typeof x !== 'string' || typeof y !== 'string' || !COORDINATE.test(x) || !COORDINATE.test(y)) return false;

    publicKey = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, ECDSA_P384, false, ['verify']);
  } catch (error) {
    // A runtime without P-384 can't check at all, which is not the key's fault
    if ((error as Error)?.name === 'NotSupportedError') throw error;
    return false;
  }
  return crypto.subtle.verify(ES384, publicKey, signature, data);
};

// The last label has a letter first: an all-digit or 0x one makes the URL parser read an IP address
const DOMAIN_NAME =
  /^(?=.{3,255}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/i;

/** The public signing key an identity publishes, as a JWK string; undefined for an identity with no signing key. */
export const getPublicSigningKey = async (odinId: string): Promise<string | undefined> => {
  // The name often comes from a document someone else wrote: nothing but a domain name goes into the URL
  if (!DOMAIN_NAME.test(odinId)) throw new Error(`Not a domain name: ${odinId.slice(0, 60)}`);
  const endpoint = new DotYouClient({ hostIdentity: odinId, api: ApiType.Guest }).getEndpoint();
  const notAnIdentity = () => new Error(`${odinId} did not answer as a Homebase identity`);

  // An instance of its own, so nothing an app set on the shared one goes to a host a document named
  const response = await axios
    .create({ withCredentials: false, timeout: 10_000 })
    .get<{ publicKeyJwk?: unknown }>(`${endpoint}/public/keys/signing`)
    .catch((error) => {
      if (error?.response?.status !== 404) throw error;
      // An identity's own "not found" is a problem answer with an error code; any web server has a 404
      if (typeof error.response.data?.errorCode !== 'string') throw notAnIdentity();
      return undefined;
    });
  if (!response) return undefined;

  const { publicKeyJwk } = response.data ?? {};
  if (typeof publicKeyJwk !== 'string' || !publicKeyJwk) throw notAnIdentity();
  return publicKeyJwk;
};
