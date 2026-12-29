import { AxiosResponse } from 'axios';
import { ApiType, DotYouClient } from '../DotYouClient';

import { cbcEncrypt, streamEncryptWithCbc, cbcDecrypt } from '../../helpers/AesEncrypt';
import {
  jsonStringify64,
  base64ToUint8Array,
  toUint8Array,
  byteArrayToString,
  splitSharedSecretEncryptedKeyHeader,
  mergeByteArrays,
  drivesEqual,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { EncryptedKeyHeader, FileMetadata, KeyHeader, TargetDrive } from './File/DriveFileTypes';
import { getSecuredBlob, streamToByteArray } from '../../helpers/BlobHelpers';
import { zkOpen, zkSeal, zkUnseal } from '../../auth/providers/ZeroKnowledgeKeys';
import { getSecurityContext } from '../SecurityData/SecurityProvider';
import { DriveGrant } from '../../network/circle/CircleDataTypes';
const OdinBlob: typeof Blob =
  (typeof window !== 'undefined' && 'CustomBlob' in window && (window.CustomBlob as typeof Blob)) ||
  Blob;

/// Encryption
export const encryptKeyHeader = async (
  dotYouClient: DotYouClient,
  keyHeader: KeyHeader,
  transferIv: Uint8Array
): Promise<EncryptedKeyHeader> => {
  const ss = dotYouClient.getSharedSecret();
  if (!ss) throw new Error('attempting to encrypt but missing the shared secret');

  const combined = [...Array.from(keyHeader.iv), ...Array.from(keyHeader.aesKey)];
  const cipher = await cbcEncrypt(new Uint8Array(combined), transferIv, ss);

  return {
    iv: transferIv,
    encryptedAesKey: cipher,
    encryptionVersion: 1,
    type: 11,
  };
};

export const encryptWithKeyheader = async <
  T extends Blob | Uint8Array,
  R = T extends Blob ? Blob : T extends typeof OdinBlob ? typeof OdinBlob : Uint8Array,
>(
  content: T,
  keyHeader: KeyHeader
): Promise<R> => {
  if (content instanceof File || content instanceof Blob || content instanceof OdinBlob) {
    try {
      const encryptedStream = await streamEncryptWithCbc(
        content.stream(),
        keyHeader.aesKey,
        keyHeader.iv
      );

      return new OdinBlob([await streamToByteArray(encryptedStream, content.type)], {
        type: content.type,
      }) as R;
    } catch (ex) {
      const customContent = content as unknown;
      if (
        customContent &&
        typeof customContent === 'object' &&
        'encrypt' in customContent &&
        customContent.encrypt &&
        typeof customContent.encrypt === 'function'
      ) {
        try {
          return (await customContent.encrypt(keyHeader.aesKey, keyHeader.iv)) as R;
        } catch (ex) {
          console.warn('Stream & custom encryption failed', ex);
        }
      }

      console.warn('fallback to full encryption', ex);
      const contentAsArray = new Uint8Array(await content.arrayBuffer());
      return (await getSecuredBlob(
        [await cbcEncrypt(contentAsArray, keyHeader.iv, keyHeader.aesKey)],
        {
          type: content.type,
        }
      )) as R;
    }
  }

  return (await cbcEncrypt(content, keyHeader.iv, keyHeader.aesKey)) as R;
};

export const encryptWithSharedSecret = async (
  dotYouClient: DotYouClient,
  o: unknown,
  iv: Uint8Array
): Promise<Uint8Array> => {
  //encrypt metadata with shared secret
  const ss = dotYouClient.getSharedSecret();
  const json = jsonStringify64(o);

  if (!ss) {
    throw new Error('attempting to encrypt but missing the shared secret');
  }

  const content = new TextEncoder().encode(json);
  const cipher = await cbcEncrypt(content, iv, ss);
  return cipher;
};

/// Decryption
export const decryptJsonContent = async (
  fileMetaData: FileMetadata,
  keyheader: KeyHeader | undefined
): Promise<string> => {
  if (
    !keyheader ||
    !fileMetaData.appData.content ||
    typeof fileMetaData.appData.content === 'object'
  )
    return fileMetaData.appData.content;

  try {
    const cipher = base64ToUint8Array(fileMetaData.appData.content);
    return byteArrayToString(await decryptUsingKeyHeader(cipher, keyheader));
  } catch (err) {
    console.warn('[odin-js]', 'Json Content Decryption failed', err);
    throw new Error('[odin-js] Json Content Decryption failed');
  }
};

export const decryptLocalContent = async (
  fileMetaData: FileMetadata<unknown, string>,
  keyheader: KeyHeader | undefined
): Promise<string | undefined> => {
  if (
    !keyheader ||
    !fileMetaData.localAppData?.content ||
    typeof fileMetaData.localAppData?.content === 'object'
  )
    return fileMetaData.localAppData?.content;

  try {
    const updatedIv =
      (fileMetaData.localAppData.iv && base64ToUint8Array(fileMetaData.localAppData.iv)) ||
      keyheader.iv;

    const cipher = base64ToUint8Array(fileMetaData.localAppData?.content);
    return byteArrayToString(
      await decryptUsingKeyHeader(cipher, {
        aesKey: keyheader.aesKey,
        iv: updatedIv,
      })
    );
  } catch (err) {
    console.warn('[odin-js]', 'Json local content Decryption failed', err);
    throw new Error('[odin-js] Json local content Decryption failed');
  }
};

export const decryptUsingKeyHeader = async (
  cipher: Uint8Array,
  keyHeader: KeyHeader
): Promise<Uint8Array> => await cbcDecrypt(cipher, keyHeader.iv, keyHeader.aesKey);

// An encrypted response's key header: from the response, or a client-locked file's file key under its payload's IV
const getResponseKeyHeader = async (
  dotYouClient: DotYouClient,
  response: AxiosResponse<ArrayBuffer>,
  payloadKeyHeader: KeyHeader | undefined
) => {
  if (response.headers.payloadencrypted !== 'True') return undefined;
  return response.headers.sharedsecretencryptedheader64
    ? await decryptKeyHeader(
        dotYouClient,
        splitSharedSecretEncryptedKeyHeader(response.headers.sharedsecretencryptedheader64)
      )
    : payloadKeyHeader;
};

export const decryptBytesResponse = async (
  dotYouClient: DotYouClient,
  response: AxiosResponse<ArrayBuffer>,
  payloadKeyHeader?: KeyHeader
): Promise<Uint8Array> => {
  const responseBa = new Uint8Array(response.data);

  // if (keyHeader) {
  //   const decryptedKeyHeader =
  //     'encryptionVersion' in keyHeader
  //       ? await decryptKeyHeader(dotYouClient, keyHeader)
  //       : keyHeader;

  //   return decryptUsingKeyHeader(responseBa, decryptedKeyHeader);
  // } else
  const keyHeader = await getResponseKeyHeader(dotYouClient, response, payloadKeyHeader);
  if (keyHeader) {
    return await decryptUsingKeyHeader(responseBa, keyHeader);
  } else if (response.headers.payloadencrypted === 'True') {
    throw new Error(`Can't decrypt; missing keyheader`);
  } else {
    return responseBa;
  }
};

export const decryptChunkedBytesResponse = async (
  dotYouClient: DotYouClient,
  response: AxiosResponse<ArrayBuffer>,
  startOffset: number,
  chunkStart: number,
  askedLength: number,
  payloadKeyHeader?: KeyHeader
) => {
  const responseBa = new Uint8Array(response.data);
  const keyHeader = await getResponseKeyHeader(dotYouClient, response, payloadKeyHeader);

  if (keyHeader) {
    const key = keyHeader.aesKey;
    const { iv, cipher, offset } = await (async () => {
      // Shorter than asked for: the payload ended here, so the answer ends in the payload's own padding
      const reachedEnd = !askedLength || responseBa.length < askedLength;
      const madePadding = reachedEnd
        ? undefined
        : (
            await cbcEncrypt(
              new Uint8Array(16).fill(16),
              responseBa.slice(responseBa.length - 16),
              key
            )
          ).slice(0, 16);
      const padded = (stored: Uint8Array) =>
        madePadding ? mergeByteArrays([stored, madePadding]) : stored;

      if (chunkStart === 0) {
        //First block
        return { iv: keyHeader.iv, cipher: padded(responseBa), offset: startOffset };
      }

      // Center blocks
      return {
        iv: responseBa.slice(0, 16),
        cipher: padded(responseBa.subarray(16)),
        // Its first 16 bytes went to the IV
        offset: startOffset - 16,
      };
    })();

    // A range that starts where the stored bytes end
    if (!cipher.length) return cipher;

    const decryptedBytes = await cbcDecrypt(cipher, iv, key);

    return decryptedBytes.slice(offset);
  } else if (response.headers.payloadencrypted === 'True') {
    // As decryptBytesResponse: a client-locked file's payload comes without a key header, and returning
    // its ciphertext as the payload would show garbage instead of failing
    throw new Error(`Can't decrypt; missing keyheader`);
  } else {
    return responseBa.slice(startOffset);
  }
};

/**
 * Whether a file's key header, as a read or a query returns it, is a deposit's: sealed to the drive's
 * write-only public key (11/'aes' otherwise). The identity server returns the type as a string.
 */
export const isSealedKeyHeader = (keyHeader: { type: number | string } | undefined | null) =>
  !!keyHeader && (keyHeader.type === 'sealed' || keyHeader.type === 12);

/**
 * Whether a key header is a zero-knowledge drive's own: the file key locked with the drive's key by an
 * owner device (13/'zkDrive').
 */
export const isZkDriveKeyHeader = (keyHeader: { type: number | string } | undefined | null) =>
  !!keyHeader && (keyHeader.type === 'zkDrive' || keyHeader.type === 13);

/**
 * Whether a key header is client-locked: sealed (a deposit) or zkDrive. The identity server returns it
 * as stored, not shared-secret encrypted, so `decryptKeyHeader` can't open it; `openClientLockedKeyHeader`
 * does, with the drive's keys (odin-core docs/zero-knowledge-drive-api-plan.md, step 2).
 */
export const isClientLockedKeyHeader = (keyHeader: { type: number | string } | undefined | null) =>
  isSealedKeyHeader(keyHeader) || isZkDriveKeyHeader(keyHeader);

type FileWithKeyHeader = {
  fileMetadata: { isEncrypted: boolean };
  sharedSecretEncryptedKeyHeader?: { type: number | string } | null;
};

/**
 * Whether a file is a deposit: encrypted, with its key header sealed to the drive's write-only key.
 * Nothing but the drive owner's browser, with that key, can open it.
 */
export const isDeposit = (file: FileWithKeyHeader) =>
  file.fileMetadata.isEncrypted && isSealedKeyHeader(file.sharedSecretEncryptedKeyHeader);

/** Whether a file is client-locked: encrypted, with a sealed or zkDrive key header. */
export const isClientLocked = (file: FileWithKeyHeader) =>
  file.fileMetadata.isEncrypted && isClientLockedKeyHeader(file.sharedSecretEncryptedKeyHeader);

/** The drive's keys that open a client-locked key header; a header needs only its own. */
export interface ClientLockKeys {
  /** The drive's write-only private key (PKCS8): opens a sealed key header */
  writeOnlyPrivateKey?: Uint8Array;
  /** The drive's key (DrvK): opens a zkDrive key header */
  driveKey?: Uint8Array;
}

/** A key header in the AES-CBC format (`aes`, `zkDrive`): the IV and AES key, encrypted under the header's IV. */
const openCbcKeyHeader = async (
  keyHeader: { iv: string | Uint8Array; encryptedAesKey: string | Uint8Array },
  key: Uint8Array
): Promise<KeyHeader> => {
  const bytes = await cbcDecrypt(
    toUint8Array(keyHeader.encryptedAesKey),
    toUint8Array(keyHeader.iv),
    key
  );
  return { iv: bytes.subarray(0, 16), aesKey: bytes.subarray(16) };
};

/** A file's key header locked with a zero-knowledge drive's key, under the file's own IV (13/'zkDrive') */
export const lockZkDriveKeyHeader = async (
  keyHeader: KeyHeader,
  driveKey: Uint8Array
): Promise<EncryptedKeyHeader> => ({
  iv: keyHeader.iv,
  encryptedAesKey: await cbcEncrypt(
    mergeByteArrays([keyHeader.iv, keyHeader.aesKey]),
    keyHeader.iv,
    driveKey
  ),
  encryptionVersion: 1,
  type: 13,
});

/**
 * Opens a client-locked key header: a sealed one with the drive's write-only private key, a zkDrive
 * one with the drive's key. Either way it holds the file's IV and AES key, which open the content and
 * every payload as for any other file.
 */
export const openClientLockedKeyHeader = async (
  keyHeader: {
    type: number | string;
    iv: string | Uint8Array;
    encryptedAesKey: string | Uint8Array;
  },
  keys: ClientLockKeys
): Promise<KeyHeader> => {
  if (isSealedKeyHeader(keyHeader)) {
    if (!keys.writeOnlyPrivateKey)
      throw new Error("A sealed key header opens only with the drive's write-only private key");
    const bytes = await zkUnseal(keyHeader.encryptedAesKey, keys.writeOnlyPrivateKey);
    return { iv: bytes.slice(0, 16), aesKey: bytes.slice(16) };
  }

  if (isZkDriveKeyHeader(keyHeader)) {
    if (!keys.driveKey) throw new Error("A zkDrive key header opens only with the drive's key");
    return openCbcKeyHeader(keyHeader, keys.driveKey);
  }

  throw new Error('Not a client-locked key header');
};

/** Where an app keeps its zero-knowledge keys, protected at rest as it sees fit; calls apply in order. */
export interface ZkKeyStorage {
  get(name: string): Promise<string | null | undefined>;
  set(name: string, value: string): Promise<void>;
  remove(name: string): Promise<void>;
}

const ZK_APP_KEY = 'zk-app-key';
const ZK_DRIVES = 'zk-drives';

let zkKeyStorage: ZkKeyStorage | undefined;
// Bumped by every clear and refresh: only the latest refresh writes, and none after a sign-out
let zkKeysGeneration = 0;

export const setZkKeyStorage = (storage: ZkKeyStorage) => {
  zkKeysGeneration++;
  zkKeyStorage = storage;
};

const zkStorage = () => {
  if (!zkKeyStorage) throw new Error('No zero-knowledge key storage: call setZkKeyStorage first');
  return zkKeyStorage;
};

export const saveZkAppKey = (appKey: Uint8Array) =>
  zkStorage().set(ZK_APP_KEY, uint8ArrayToBase64(appKey));

export const clearZkKeys = async () => {
  zkKeysGeneration++;
  await zkKeyStorage?.remove(ZK_APP_KEY);
  await zkKeyStorage?.remove(ZK_DRIVES);
};

/** Keeps the locked keys of the app's zero-knowledge drives from `GET /auth/context`, at start and after a sign-in. */
export const refreshZkDriveKeys = async (dotYouClient: DotYouClient) => {
  // Only an app's own grants carry its zero-knowledge drives; any other context would wipe them
  if (dotYouClient.getType() !== ApiType.App) return;
  const generation = ++zkKeysGeneration;
  const context = await getSecurityContext(dotYouClient);
  const drives = context.permissionContext.permissionGroups
    .flatMap((group) => group.driveGrants ?? [])
    .filter((grant) => grant.isZeroKnowledge);
  if (generation === zkKeysGeneration) await zkStorage().set(ZK_DRIVES, JSON.stringify(drives));
};

/**
 * A drive of the signed-in identity's: undefined when it isn't zero knowledge (the shared secret opens it), null when
 * this device can't open it (no app key, or no copy of the drive's key for the app yet: sign in again with `zkAppKey`).
 */
export const getZkDriveKey = async (
  targetDrive: TargetDrive
): Promise<ClientLockKeys | null | undefined> => {
  if (!zkKeyStorage) return undefined;
  const drives: DriveGrant[] = JSON.parse((await zkKeyStorage.get(ZK_DRIVES)) || '[]');
  const zkDrive = drives.find((d) => drivesEqual(d.permissionedDrive.drive, targetDrive));
  if (!zkDrive) return undefined;

  const appKey = await getZkAppKey();
  if (!appKey || !zkDrive.zkAppKeyEncryptedStorageKey) return null;

  const driveKey = await zkOpen(zkDrive.zkAppKeyEncryptedStorageKey, appKey).catch(() => undefined);
  if (!driveKey) return null;

  return {
    driveKey,
    writeOnlyPrivateKey: zkDrive.zkStorageKeyEncryptedWriteOnlyPrivateKey
      ? await zkOpen(zkDrive.zkStorageKeyEncryptedWriteOnlyPrivateKey, driveKey).catch(
          () => undefined
        )
      : undefined,
  };
};

/** The app's zero-knowledge key on this device, which opens its drives' and its circles' keys */
export const getZkAppKey = async () => {
  const appKey = await zkKeyStorage?.get(ZK_APP_KEY);
  return appKey ? base64ToUint8Array(appKey) : undefined;
};

/** Changes with every sign-in and sign-out, so what was opened with the keys before can be dropped */
export const getZkKeysGeneration = () => zkKeysGeneration;

export interface ClientLockOptions {
  /** A drive's write-only public key (getDrivePublicKey): without the drive's key, deposit the file sealed to it */
  sealTo?: string;
  /** A member's update of a file shared with them (14/'share'): keeps the file key, sending the new IV alone */
  throughShare?: boolean;
}

const sealToDriveKey = async (
  keyHeader: KeyHeader,
  publicKeyJwk: string
): Promise<EncryptedKeyHeader> => ({
  iv: keyHeader.iv,
  encryptedAesKey: base64ToUint8Array(
    await zkSeal(mergeByteArrays([keyHeader.iv, keyHeader.aesKey]), publicKeyJwk)
  ),
  encryptionVersion: 1,
  type: 12,
});

/** A key comes from its recipient's own server: one that can't be used leaves out that recipient, not the whole send */
export const sealKeyHeaderForRecipients = async (
  keyHeader: KeyHeader | undefined,
  publicKeyJwks: Record<string, string> | undefined
): Promise<Record<string, EncryptedKeyHeader> | undefined> => {
  if (!keyHeader || !publicKeyJwks) return undefined;

  const sealed: Record<string, EncryptedKeyHeader> = {};
  await Promise.all(
    Object.entries(publicKeyJwks).map(async ([odinId, publicKeyJwk]) => {
      try {
        // The server knows a recipient by their name in lower case
        sealed[odinId.toLowerCase()] = await sealToDriveKey(keyHeader, publicKeyJwk);
      } catch (error) {
        console.warn(`[odin-js:sealKeyHeaderForRecipients] ${odinId} has no usable key`, error);
      }
    })
  );
  return sealed;
};

/** Throws on a zero-knowledge drive this device can't open: the server would refuse an `aes` key header there */
export const clientLockKeyHeader = async (
  keyHeader: KeyHeader,
  targetDrive: TargetDrive | undefined,
  options?: ClientLockOptions
): Promise<EncryptedKeyHeader | undefined> => {
  if (options?.throughShare)
    return { iv: keyHeader.iv, encryptedAesKey: new Uint8Array(), encryptionVersion: 1, type: 14 };

  const keys = targetDrive && (await getZkDriveKey(targetDrive));
  if (keys?.driveKey) return lockZkDriveKeyHeader(keyHeader, keys.driveKey);
  if (options?.sealTo) return sealToDriveKey(keyHeader, options.sealTo);
  if (keys === null)
    throw new Error(
      'This device holds no key for the zero-knowledge drive: sign in again with zkAppKey'
    );
  return undefined;
};

/** null for a client-locked key header this device can't open, so one such file can't fail a whole read */
export const openKeyHeader = async (
  dotYouClient: DotYouClient,
  getDriveKeys: () => Promise<ClientLockKeys | null | undefined>,
  file: FileWithKeyHeader
) => {
  const keyHeader = file.sharedSecretEncryptedKeyHeader as EncryptedKeyHeader | undefined;
  if (!keyHeader) return null;
  if (!isClientLocked(file)) return decryptKeyHeader(dotYouClient, keyHeader);

  const keys = await getDriveKeys();
  if (!keys) return null;
  const opening = openClientLockedKeyHeader(keyHeader, keys);
  // A deposit is someone else's write: one this device can't open (no write-only key, an older key) is skipped
  return isDeposit(file) ? opening.catch(() => null) : opening;
};

export const decryptKeyHeader = async (
  dotYouClient: DotYouClient,
  encryptedKeyHeader: EncryptedKeyHeader | KeyHeader,
  targetDrive?: TargetDrive
): Promise<KeyHeader> => {
  const encryptedKeyHeaderIsAlreadyDecrypted =
    'iv' in encryptedKeyHeader && 'aesKey' in encryptedKeyHeader;
  if (encryptedKeyHeaderIsAlreadyDecrypted) {
    return encryptedKeyHeader as KeyHeader;
  }

  // A client-locked key header is locked with the drive's keys, not the shared secret
  if (isClientLockedKeyHeader(encryptedKeyHeader)) {
    const keys = targetDrive && (await getZkDriveKey(targetDrive));
    if (!keys)
      throw new Error(
        "A client-locked key header opens only with the drive's keys (openClientLockedKeyHeader)"
      );
    return openClientLockedKeyHeader(encryptedKeyHeader, keys);
  }

  const ss = dotYouClient.getSharedSecret();
  if (!ss) throw new Error('attempting to decrypt but missing the shared secret');

  return openCbcKeyHeader(encryptedKeyHeader, ss);
};
