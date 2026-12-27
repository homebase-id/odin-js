import axios from 'axios';
import { ApiType, DotYouClient } from '../../core/DotYouClient';
import { getZkAppKey } from '../../core/DriveData/SecurityHelpers';
import { getSecurityContext } from '../../core/SecurityData/SecurityProvider';
import { ECDSA_P384, zkOpen } from './ZeroKnowledgeKeys';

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
      'This device holds no zero-knowledge app key to open the signing key with: sign in again with zkAppKey'
    );

  const privateKeyPkcs8 = await zkOpen(lockedCopy, appKey).catch(() => {
    throw new Error(
      "The app's copy of the signing key does not open with this device's zero-knowledge app key"
    );
  });

  return crypto.subtle.importKey('pkcs8', privateKeyPkcs8, ECDSA_P384, false, ['sign']);
};

/** ES384: ECDSA on P-384 with SHA-384. The signature is raw: r then s, 48 bytes each. */
export const signEs384 = async (privateKey: CryptoKey, data: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.sign(ES384, privateKey, data));

/** False too for a key that is not a P-384 public key, or carries the private part, and for a signature of any other shape. */
export const verifyEs384 = async (
  publicKeyJwk: string,
  signature: Uint8Array,
  data: Uint8Array
): Promise<boolean> => {
  try {
    // Only these four members count, as on the other platforms: a browser would let `alg`, `use` or `key_ops` decide
    const { kty, crv, x, y, d } = JSON.parse(publicKeyJwk);
    if (kty !== 'EC' || crv !== 'P-384' || d !== undefined) return false;

    const publicKey = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, ECDSA_P384, false, ['verify']);
    return await crypto.subtle.verify(ES384, publicKey, signature, data);
  } catch {
    return false;
  }
};

/** The public signing key an identity publishes, as a JWK string; undefined for an identity with no signing key. */
export const getPublicSigningKey = async (odinId: string): Promise<string | undefined> => {
  const endpoint = new DotYouClient({ hostIdentity: odinId, api: ApiType.Guest }).getEndpoint();

  return axios
    .get<{ publicKeyJwk: string }>(`${endpoint}/public/keys/signing`, { withCredentials: false })
    .then((response) => response.data.publicKeyJwk)
    .catch((error) => (error?.response?.status === 404 ? undefined : Promise.reject(error)));
};
