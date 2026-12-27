import axios from 'axios';
import { ApiType, DotYouClient } from '../../core/DotYouClient';
import { getZkAppKey } from '../../core/DriveData/SecurityHelpers';
import { getSecurityContext } from '../../core/SecurityData/SecurityProvider';
import { zkOpen } from './ZeroKnowledgeKeys';

// Signing with an identity's signing key (odin-core docs/owner-keys.md, "The signing key"): bytes in, a
// signature out. What the bytes are, and the format a signature is kept in, is the app's business.

const ECDSA_P384 = { name: 'ECDSA', namedCurve: 'P-384' };
const ES384 = { name: 'ECDSA', hash: 'SHA-384' };

/**
 * The identity's signing key for the signed-in app: the app's copy from `GET /auth/context`, opened with the
 * app's zero-knowledge key on this device. The key signs (`signEs384`) and can't be exported. Undefined when the
 * app has no copy: it wasn't given the permission to sign documents, or its copy hasn't been made yet. Throws
 * when there is a copy this device can't open.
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

/**
 * Whether `signature` (raw, 96 bytes) is the key's ES384 signature of `data`. False too for a key that is not a
 * P-384 public key as a JWK, and for a signature of any other shape.
 */
export const verifyEs384 = async (
  publicKeyJwk: string | JsonWebKey,
  signature: Uint8Array,
  data: Uint8Array
): Promise<boolean> => {
  try {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      typeof publicKeyJwk === 'string' ? JSON.parse(publicKeyJwk) : publicKeyJwk,
      ECDSA_P384,
      false,
      ['verify']
    );
    return await crypto.subtle.verify(ES384, publicKey, signature, data);
  } catch {
    return false;
  }
};

/**
 * The public signing key an identity publishes, as a JWK string; undefined for an identity with no signing key.
 * Asked of the identity itself, without credentials.
 */
export const getPublicSigningKey = async (odinId: string): Promise<string | undefined> => {
  const endpoint = new DotYouClient({ hostIdentity: odinId, api: ApiType.Guest }).getEndpoint();

  return axios
    .get<{ publicKeyJwk: string }>(`${endpoint}/public/keys/signing`, { withCredentials: false })
    .then((response) => response.data.publicKeyJwk)
    .catch((error) => (error?.response?.status === 404 ? undefined : Promise.reject(error)));
};
