import {
  createEccPair,
  getEccSharedSecret,
  importRemotePublicEccKey,
  aesGcmEncryptWithEccSharedSecret,
  exportEccPublicKey,
  prepareAuthPassword,
  type AuthenticationReplyNonce,
  type NonceData,
} from '@homebase-id/js-lib/auth';
import { DotYouClient } from '@homebase-id/js-lib/core';
import {
  base64ToUint8Array,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '@homebase-id/js-lib/helpers';

export { prepareAuthPassword, type NonceData };

export interface PublicKeyData {
  publicKeyJwkBase64Url: string;
  crC32c: number;
  expiration: number;
}

/** The host's offline ECC key, which a reset encrypts its recovery secret to. */
export const getPublicKey = async (dotYouClient: DotYouClient): Promise<PublicKeyData> =>
  dotYouClient
    .createAxiosClient({ overrideEncryption: true })
    .get<PublicKeyData>('/auth/owner/publickey_ecc?keyType=offlineKey')
    .then((response) => response.data);

export const getNonce = async (dotYouClient: DotYouClient): Promise<NonceData> => {
  const client = dotYouClient.createAxiosClient({overrideEncryption: true});
  return client
    .get('/auth/owner/nonce')
    .then((response) => {
      return response.data;
    })
    .catch(dotYouClient.handleErrorResponse);
};

/** Fresh salts, for setting a password. */
export const getSalts = async (dotYouClient: DotYouClient): Promise<NonceData> => {
  const client = dotYouClient.createAxiosClient({overrideEncryption: true});
  return client.get('/auth/owner/getsalts').then((response) => {
    return response.data;
  });
};

/** Proof of the password against a fresh nonce, for an endpoint that wants the password itself. */
export const preparePasswordProof = async (dotYouClient: DotYouClient, password: string) =>
  prepareAuthPassword(password, await getNonce(dotYouClient));

export const encryptRecoveryKey = async (
  recoveryKey: string,
  nonceData: AuthenticationReplyNonce,
  publicKey: PublicKeyData
) => {
  const hostEccPublicKey = await importRemotePublicEccKey(publicKey.publicKeyJwkBase64Url);

  const clientEccKey = await createEccPair();
  const clientprivateKey = clientEccKey.privateKey;

  const exchangedSecret = new Uint8Array(
    await getEccSharedSecret(clientprivateKey, hostEccPublicKey, nonceData.nonce64)
  );
  const encrytpedGcm = await aesGcmEncryptWithEccSharedSecret(
    exchangedSecret,
    base64ToUint8Array(nonceData.nonce64),
    stringToUint8Array(recoveryKey)
  );

  return {
    remotePublicKeyJwk: await exportEccPublicKey(clientEccKey.publicKey),
    salt: nonceData.nonce64,
    iv: nonceData.nonce64,
    keyType : "OfflineKey",
    encryptionPublicKeyCrc32: publicKey.crC32c,
    encryptedData: uint8ArrayToBase64(encrytpedGcm),
  };
};
