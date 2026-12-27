import axios from 'axios';
import { ApiType, DotYouClient } from '../../core/DotYouClient';
import { getZkAppKey } from '../../core/DriveData/SecurityHelpers';
import { getSecurityContext } from '../../core/SecurityData/SecurityProvider';
import { ECDSA_P384 } from './EcdsaP384';
import { zkOpen } from './ZeroKnowledgeKeys';

// Bytes in, a signature out: what the bytes are, and the format a signature is kept in, is the app's business.

const ES384 = { name: 'ECDSA', hash: 'SHA-384' };

/**
 * The identity's signing key for the signed-in app. Undefined when the app has no copy (no permission to sign
 * documents, or the copy isn't made yet); throws when there is a copy this device can't open.
 */
export const getAppSigningKey = async (
  dotYouClient: DotYouClient
): Promise<CryptoKey | undefined> => {
  const context = await getSecurityContext(dotYouClient);
  const lockedCopy = context.permissionContext.zkAppKeyEncryptedSigningPrivateKey;
  if (!lockedCopy) return undefined;

  const appKey = await getZkAppKey();
  if (!appKey)
    throw new Error(
      'This device holds no zero-knowledge app key to open the signing key with: the app must call setZkKeyStorage and sign in with zkAppKey'
    );

  const privateKeyPkcs8 = await zkOpen(lockedCopy, appKey).catch((cause) => {
    throw new Error(
      "The app's copy of the signing key does not open with this device's zero-knowledge app key",
      { cause }
    );
  });

  return crypto.subtle.importKey('pkcs8', privateKeyPkcs8, ECDSA_P384, false, ['sign']);
};

/** ES384: ECDSA on P-384 with SHA-384. The signature is raw: r then s, 48 bytes each. */
export const signEs384 = async (privateKey: CryptoKey, data: Uint8Array): Promise<Uint8Array> => {
  if ((privateKey.algorithm as EcKeyAlgorithm).namedCurve !== ECDSA_P384.namedCurve)
    throw new Error('signEs384 needs a P-384 key');
  return new Uint8Array(await crypto.subtle.sign(ES384, privateKey, data));
};

// 48 bytes as base64url, in its one spelling: no padding, no other alphabet, no whitespace
const COORDINATE = /^[A-Za-z0-9_-]{64}$/;

/**
 * False too for a key that is not a P-384 public key, or carries the private part, and for a signature of any other
 * shape. A format with rules for the JWK's text (a member named twice, say) checks those itself first.
 */
export const verifyEs384 = async (
  publicKeyJwk: string,
  signature: Uint8Array,
  data: Uint8Array
): Promise<boolean> => {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is not available here (a page not served over https?)');

  let publicKey: CryptoKey;
  try {
    // Only these four members count: a browser would let `alg`, `use` or `key_ops` decide, and runtimes differ in
    // the spellings of x and y they take
    const { kty, crv, x, y, d } = JSON.parse(publicKeyJwk);
    if (kty !== 'EC' || crv !== 'P-384' || d !== undefined) return false;
    if (typeof x !== 'string' || typeof y !== 'string' || !COORDINATE.test(x) || !COORDINATE.test(y)) return false;

    publicKey = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, ECDSA_P384, false, ['verify']);
  } catch {
    return false;
  }
  return crypto.subtle.verify(ES384, publicKey, signature, data);
};

const DOMAIN_NAME = /^(?=.{3,255}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/** The public signing key an identity publishes, as a JWK string; undefined for an identity with no signing key. */
export const getPublicSigningKey = async (odinId: string): Promise<string | undefined> => {
  // The name often comes from a document someone else wrote: nothing but a domain name goes into the URL
  if (!DOMAIN_NAME.test(odinId)) throw new Error(`Not a domain name: ${odinId}`);
  const endpoint = new DotYouClient({ hostIdentity: odinId, api: ApiType.Guest }).getEndpoint();

  const response = await axios
    .get<{ publicKeyJwk?: unknown }>(`${endpoint}/public/keys/signing`, { withCredentials: false })
    .catch((error) => (error?.response?.status === 404 ? undefined : Promise.reject(error)));
  if (!response) return undefined;

  const { publicKeyJwk } = response.data ?? {};
  if (typeof publicKeyJwk !== 'string') throw new Error(`${odinId} did not answer as a Homebase identity`);
  return publicKeyJwk;
};
