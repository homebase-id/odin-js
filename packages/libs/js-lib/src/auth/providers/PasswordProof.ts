import {
  base64ToUint8Array,
  getRandom16ByteArray,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import {
  aesGcmEncryptWithEccSharedSecret,
  createEccPair,
  exportEccPublicKey,
  getEccSharedSecret,
  importRemotePublicEccKey,
} from './EccKeyProvider';
import { pbkdf2HmacSha256 } from './ZeroKnowledgeKeys';

export interface NonceData {
  crc: number;
  id: string;
  nonce64: string;
  publicJwk: string;
  saltKek64: string;
  saltPassword64: string;
}

export interface AuthenticationReplyNonce {
  nonce64: string;
  nonceHashedPassword64: string;
  crc: number;
  gcmEncrypted64: string;
  publicKeyJwk: string;
}

interface AuthenticationPayload {
  hpwd64: string;
  kek64: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  secret: any;
}

/** Proof of the owner's password against a nonce of the host: the password itself is never sent */
export const prepareAuthPassword = async (
  password: string,
  nonceData: NonceData
): Promise<AuthenticationReplyNonce> => {
  const [hashedPassword64, keK64] = await Promise.all([
    pbkdf2Base64(password, nonceData.saltPassword64),
    pbkdf2Base64(password, nonceData.saltKek64),
  ]);

  const hashNoncePassword64 = await pbkdf2Base64(hashedPassword64, nonceData.nonce64);

  const hostBase64PublicJWK = uint8ArrayToBase64(stringToUint8Array(nonceData.publicJwk));
  const hostEccPublicKey = await importRemotePublicEccKey(hostBase64PublicJWK);

  const clientEccKey = await createEccPair();
  const clientprivateKey = clientEccKey.privateKey;

  const exchangedSecret = new Uint8Array(
    await getEccSharedSecret(clientprivateKey, hostEccPublicKey, nonceData.nonce64)
  );

  const payload: AuthenticationPayload = {
    hpwd64: hashedPassword64,
    kek64: keK64,
    secret: uint8ArrayToBase64(getRandom16ByteArray()),
  };
  const encryptable = JSON.stringify(payload);
  const encryptedGcm = await aesGcmEncryptWithEccSharedSecret(
    exchangedSecret,
    base64ToUint8Array(nonceData.nonce64),
    stringToUint8Array(encryptable)
  );

  return {
    nonce64: nonceData.nonce64,
    nonceHashedPassword64: hashNoncePassword64,
    crc: nonceData.crc,
    gcmEncrypted64: uint8ArrayToBase64(encryptedGcm),
    publicKeyJwk: await exportEccPublicKey(clientEccKey.publicKey),
  };
};

const pbkdf2Base64 = async (password: string, salt64: string): Promise<string> =>
  uint8ArrayToBase64(await pbkdf2HmacSha256(password, base64ToUint8Array(salt64)));
