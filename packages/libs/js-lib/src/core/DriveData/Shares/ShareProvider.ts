import { DotYouClient } from '../../DotYouClient';
import { getAxiosClientV2 } from '../File/DriveFileHelper';
import { EncryptedKeyHeader, KeyHeader, TargetDrive } from '../File/DriveFileTypes';
import { DriveSharingModel } from '../Drive/DriveTypes';
import {
  decryptKeyHeader,
  getZkAppKey,
  getZkDriveKey,
  getZkKeysGeneration,
} from '../SecurityHelpers';
import { getNewId, getRandom16ByteArray, toUint8Array } from '../../../helpers/DataUtil';
import {
  lockCircleKey,
  lockFileKey,
  lockFileKeyByGlobalTransitId,
  openCircleKey,
  openFileKey,
  sealCircleKey,
  unsealCircleKey,
} from './ShareKeys';

export interface ShareRequest {
  /** None for a new file's shares, which are the upload's */
  fileId?: string;
  circleId: string;
  /** DrivePermissionType bits */
  permissions: number;
  expiresAt?: number;
  lockedFileKey?: string;
}

/** Withdrawn when it has no permissions */
export interface ShareRow {
  circleId: string;
  /** The server's names, e.g. 'read, write' */
  permissions: string;
  expiresAt?: number | null;
  created: number;
  modified: number;
}

export interface NewFileShare {
  circleId: string;
  circleKey: Uint8Array;
  permissions: number;
  expiresAt?: number;
}

export interface DrivePublicKey {
  publicKeyJwk: string;
  publicKeyCrc32: number;
  isZeroKnowledge: boolean;
  sharingModel: DriveSharingModel;
  callerMayWrite: boolean;
}

const MAX_SHARES_PER_REQUEST = 100;
const MAX_SEALED_KEYS_PER_REQUEST = 500;

const circleShareKeyRoot = (circleId: string) => `/connections/circles/${circleId}/share-key`;

export const getCircleShareKey = (dotYouClient: DotYouClient, circleId: string) =>
  getAxiosClientV2(dotYouClient)
    .get<{ appKeyLockedShareKey?: string | null }>(circleShareKeyRoot(circleId))
    .then((response) => response.data.appKeyLockedShareKey ?? null);

export const setCircleShareKey = (
  dotYouClient: DotYouClient,
  circleId: string,
  appKeyLockedShareKey: string
) =>
  getAxiosClientV2(dotYouClient)
    .put(circleShareKeyRoot(circleId), { appKeyLockedShareKey })
    .then(() => undefined);

/** Owner console only: files shared under the old key no longer open */
export const resetCircleShareKey = (dotYouClient: DotYouClient, circleId: string) =>
  getAxiosClientV2(dotYouClient)
    .delete(circleShareKeyRoot(circleId))
    .then(() => undefined);

export const getUnsealedCircleMembers = (dotYouClient: DotYouClient, circleId: string) =>
  getAxiosClientV2(dotYouClient)
    .get<string[]>(`${circleShareKeyRoot(circleId)}/unsealed-members`)
    .then((response) => response.data);

export const setSealedCircleShareKeys = (
  dotYouClient: DotYouClient,
  circleId: string,
  sealedFrom: string,
  members: { odinId: string; sealedKey: string }[]
) =>
  getAxiosClientV2(dotYouClient)
    .put(`${circleShareKeyRoot(circleId)}/members`, { sealedFrom, members })
    .then(() => undefined);

export const getMySealedCircleShareKey = (
  dotYouClient: DotYouClient,
  odinId: string,
  circleId: string
) =>
  getAxiosClientV2(dotYouClient)
    .get<{
      sealedKey?: string | null;
    }>(`/peer/${encodeURIComponent(odinId)}/circles/${circleId}/share-key`)
    .then((response) => response.data.sealedKey ?? null);

export const getDrivePublicKey = (
  dotYouClient: DotYouClient,
  odinId: string,
  appSlug: string,
  driveSlug: string
) =>
  getAxiosClientV2(dotYouClient)
    .get<DrivePublicKey>(
      `/peer/${encodeURIComponent(odinId)}/apps/${appSlug}/drives/${driveSlug}/public-key`
    )
    .then((response) => response.data);

// Members' opened circle keys, dropped at every sign-in and sign-out, or when one fails to open a file key
const memberCircleKeys = new Map<string, Promise<Uint8Array>>();
let memberCircleKeysGeneration = getZkKeysGeneration();

/** Made and set on the first share. Fetched every time, not cached: another device may reset it */
export const getOwnCircleKey = async (dotYouClient: DotYouClient, circleId: string) => {
  const appKey = await getZkAppKey();
  if (!appKey) throw new Error("A circle's key opens only with the app's zero-knowledge key");

  const locked =
    (await getCircleShareKey(dotYouClient, circleId)) ??
    (await setNewCircleKey(dotYouClient, circleId, appKey));
  return { locked, key: await openCircleKey(appKey, locked, circleId) };
};

// Another device that set the circle's key first wins: its key is the one to use
const setNewCircleKey = async (
  dotYouClient: DotYouClient,
  circleId: string,
  appKey: Uint8Array
) => {
  const locked = await lockCircleKey(appKey, getRandom16ByteArray(), circleId);
  try {
    await setCircleShareKey(dotYouClient, circleId, locked);
    return locked;
  } catch (error) {
    const winner =
      (error as { response?: { data?: { errorCode?: string } } }).response?.data?.errorCode ===
        'circleShareKeyAlreadySet' && (await getCircleShareKey(dotYouClient, circleId));
    if (!winner) throw error;
    return winner;
  }
};

/** Seals to each unsealed member's drive of the same slugs; returns the members sealed to, the rest wait for a later call */
export const sealCircleKeyToMembers = async (
  dotYouClient: DotYouClient,
  circleId: string,
  appSlug: string,
  driveSlug: string
) => {
  const members = await getUnsealedCircleMembers(dotYouClient, circleId);
  if (!members.length) return [];

  const { locked, key } = await getOwnCircleKey(dotYouClient, circleId);
  const sealed = (
    await Promise.all(
      members.map(async (odinId) => {
        const drive = await getDrivePublicKey(dotYouClient, odinId, appSlug, driveSlug).catch(
          (error) => (error?.response?.status === 404 ? undefined : Promise.reject(error))
        );
        // Never to a drive whose key others hold
        if (!drive?.isZeroKnowledge || drive.sharingModel === 'collaborative') return undefined;
        return {
          odinId,
          sealedKey: await sealCircleKey(key, drive.publicKeyJwk, circleId, odinId),
        };
      })
    )
  ).filter((member) => !!member);

  for (let i = 0; i < sealed.length; i += MAX_SEALED_KEYS_PER_REQUEST)
    await setSealedCircleShareKeys(
      dotYouClient,
      circleId,
      locked,
      sealed.slice(i, i + MAX_SEALED_KEYS_PER_REQUEST)
    );
  return sealed.map((member) => member.odinId);
};

/** Opened with the write-only key of `ownDrive`, this identity's drive the owner sealed it to */
export const getMemberCircleKey = (
  dotYouClient: DotYouClient,
  odinId: string,
  circleId: string,
  ownDrive: TargetDrive
) => {
  if (memberCircleKeysGeneration !== getZkKeysGeneration()) {
    memberCircleKeys.clear();
    memberCircleKeysGeneration = getZkKeysGeneration();
  }
  const name = `${odinId}|${circleId}|${ownDrive.alias}`;
  const cached = memberCircleKeys.get(name);
  if (cached) return cached;

  const promise = (async () => {
    const sealed = await getMySealedCircleShareKey(dotYouClient, odinId, circleId);
    if (!sealed)
      throw new Error(`${odinId} hasn't sealed circle ${circleId}'s key to this identity yet`);

    const writeOnlyPrivateKey = (await getZkDriveKey(ownDrive))?.writeOnlyPrivateKey;
    if (!writeOnlyPrivateKey)
      throw new Error(
        'This device holds no write-only key for the drive circle keys are sealed to'
      );

    return unsealCircleKey(sealed, writeOnlyPrivateKey, circleId, dotYouClient.getHostIdentity());
  })();
  memberCircleKeys.set(name, promise);
  promise.catch(() => memberCircleKeys.delete(name));
  return promise;
};

export const isShareKeyHeader = (keyHeader: { type: number | string } | undefined | null) =>
  !!keyHeader && (keyHeader.type === 'share' || keyHeader.type === 14);

/** A share's key header opens with the circle's key sealed to this identity's drive of the same alias */
export const decryptKeyHeaderOverPeer = async (
  dotYouClient: DotYouClient,
  odinId: string,
  targetDrive: TargetDrive,
  file: {
    fileId?: string;
    fileMetadata: { globalTransitId?: string };
    sharedSecretEncryptedKeyHeader: EncryptedKeyHeader | KeyHeader;
    shares?: ShareRow[];
  }
): Promise<KeyHeader> => {
  const keyHeader = file.sharedSecretEncryptedKeyHeader;
  if (!('type' in keyHeader) || !isShareKeyHeader(keyHeader))
    return decryptKeyHeader(dotYouClient, keyHeader);

  // The server puts the share it read the file through first
  const circleId = file.shares?.[0]?.circleId;
  if (!circleId) throw new Error(`File ${file.fileId} came with a share key header but no share`);

  const circleKey = getMemberCircleKey(dotYouClient, odinId, circleId, targetDrive);
  const open = async (key: Uint8Array) =>
    openFileKey(
      key,
      keyHeader.encryptedAesKey,
      targetDrive.alias,
      file.fileId,
      file.fileMetadata.globalTransitId,
      circleId
    );
  const aesKey = await open(await circleKey).catch(async () => {
    // The owner may have reset the circle's key since it was cached: once more with a fresh copy, shared by the page
    const name = `${odinId}|${circleId}|${targetDrive.alias}`;
    if (memberCircleKeys.get(name) === circleKey) memberCircleKeys.delete(name);
    return open(await getMemberCircleKey(dotYouClient, odinId, circleId, targetDrive));
  });
  return { iv: toUint8Array(keyHeader.iv), aesKey };
};

/** Up to 100 shares, all or none */
export const writeShares = (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  shares: ShareRequest[]
) =>
  getAxiosClientV2(dotYouClient)
    .put(`/drives/${targetDrive.alias}/shares`, { shares })
    .then(() => undefined);

export const getShares = (dotYouClient: DotYouClient, targetDrive: TargetDrive, fileId: string) =>
  getAxiosClientV2(dotYouClient)
    .get<ShareRow[]>(`/drives/${targetDrive.alias}/files/${fileId}/shares`)
    .then((response) => response.data);

/** The row stays, with no permissions, so members' sync sees the share go */
export const withdrawShare = (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  fileId: string,
  circleId: string
) =>
  getAxiosClientV2(dotYouClient)
    .delete(`/drives/${targetDrive.alias}/files/${fileId}/shares/${circleId}`)
    .then(() => undefined);

/** Then seal the circle's key to its members with sealCircleKeyToMembers */
export const shareFiles = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  files: {
    fileId: string;
    fileMetadata: { isEncrypted: boolean };
    sharedSecretEncryptedKeyHeader: EncryptedKeyHeader;
  }[],
  circleId: string,
  permissions: number,
  expiresAt?: number
) => {
  const { key } = await getOwnCircleKey(dotYouClient, circleId);
  const shares = await Promise.all(
    files.map(async (file) => ({
      fileId: file.fileId,
      circleId,
      permissions,
      expiresAt,
      lockedFileKey: file.fileMetadata.isEncrypted
        ? await lockFileKey(
            key,
            (await decryptKeyHeader(dotYouClient, file.sharedSecretEncryptedKeyHeader, targetDrive))
              .aesKey,
            targetDrive.alias,
            file.fileId,
            circleId
          )
        : undefined,
    }))
  );

  for (let i = 0; i < shares.length; i += MAX_SHARES_PER_REQUEST)
    await writeShares(dotYouClient, targetDrive, shares.slice(i, i + MAX_SHARES_PER_REQUEST));
};

/** Bound to a global transit id picked here, as the new file has no id yet */
export const lockNewFileShares = async (
  driveId: string,
  keyHeader: KeyHeader | undefined,
  shares: NewFileShare[]
) => {
  const globalTransitId = getNewId();
  return {
    globalTransitId,
    shares: await Promise.all(
      shares.map(async ({ circleId, circleKey, permissions, expiresAt }) => ({
        circleId,
        permissions,
        expiresAt,
        lockedFileKey:
          keyHeader &&
          (await lockFileKeyByGlobalTransitId(
            circleKey,
            keyHeader.aesKey,
            driveId,
            globalTransitId,
            circleId
          )),
      }))
    ),
  };
};
