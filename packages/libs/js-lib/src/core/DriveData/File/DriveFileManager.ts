import { AxiosRequestConfig } from 'axios';
import { assertIfDefined } from '../../../helpers/DataUtil';
import { DotYouClient } from '../../DotYouClient';
import { getAxiosClientV2 } from './DriveFileHelper';
import { EncryptedKeyHeader, HomebaseFile, SystemFileType } from './DriveFileTypes';
import { TargetDrive } from './DriveFileTypes';
import {
  getZkDriveKey,
  isDeposit,
  lockZkDriveKeyHeader,
  openClientLockedKeyHeader,
} from '../SecurityHelpers';

/// Delete methods:
export const deleteFile = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  fileId: string,
  recipients?: string[],
  systemFileType?: SystemFileType,
  axiosConfig?: AxiosRequestConfig,
  hardDelete?: boolean
): Promise<boolean | void> => {
  assertIfDefined('TargetDrive', targetDrive);
  assertIfDefined('FileId', fileId);

  const client = getAxiosClientV2(dotYouClient, systemFileType);

  // The empty body is only for the shared-secret interceptor to encrypt
  const fileRoot = `/drives/${targetDrive.alias}/files/${fileId}`;
  const request = hardDelete
    ? client.post(`${fileRoot}/hard-delete`, {}, axiosConfig)
    : client.post(`${fileRoot}/delete`, { recipients: recipients }, axiosConfig);

  return request
    .then((response) => {
      if (response.status === 200) {
        return true;
      }

      return false;
    })
    .catch((error) => {
      console.error('[odin-js:deleteFile]', error);
      throw error;
    });
};

export const deleteFiles = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  fileIds: string[],
  recipients?: string[],
  systemFileType?: SystemFileType,
  axiosConfig?: AxiosRequestConfig
): Promise<boolean | void> => {
  assertIfDefined('TargetDrive', targetDrive);
  assertIfDefined('FileIds', fileIds);

  const client = getAxiosClientV2(dotYouClient, systemFileType);

  const request = {
    requests: fileIds.map((fileId) => ({
      fileId: fileId,
      recipients: recipients,
    })),
  };

  return client
    .post(`/drives/${targetDrive.alias}/files/delete-batch/by-file-id`, request, axiosConfig)
    .then((response) => {
      if (response.status === 200) return true;

      return false;
    })
    .catch((error) => {
      console.error('[odin-js:deleteFileByGroupId]', error);
      throw error;
    });
};

export const deleteFilesByGroupId = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  groupIds: string[],
  recipients?: string[],
  systemFileType?: SystemFileType,
  axiosConfig?: AxiosRequestConfig
): Promise<boolean | void> => {
  assertIfDefined('TargetDrive', targetDrive);
  assertIfDefined('GroupIds', groupIds);

  const client = getAxiosClientV2(dotYouClient, systemFileType);

  const request = {
    requests: groupIds.map((groupId) => ({
      groupId: groupId,
      recipients: recipients,
    })),
  };

  return client
    .post(`/drives/${targetDrive.alias}/files/delete-batch/by-group-id`, request, axiosConfig)
    .then((response) => {
      if (response.status === 200) return true;

      return false;
    })
    .catch((error) => {
      console.error('[odin-js:deleteFileByGroupId]', error);
      throw error;
    });
};

export interface TransformKeyHeaderResult {
  fileId: string;
  /** The zkDrive key header now stored; null when refused */
  keyHeader: EncryptedKeyHeader | null;
  /**
   * Why the file kept its sealed key header, null on success: 'versionTagMismatch' (it changed since it was read:
   * transform it on its next read), 'notSealed' (another device transformed it already), 'invalidKeyHeader' (not the
   * IV the content was encrypted with), 'fileNotFound' or 'cannotUpdateNonActiveFile'.
   */
  errorCode: string | null;
}

const MAX_TRANSFORMS_PER_REQUEST = 1000;

/**
 * Stores the drive's own (zkDrive) key header in place of each deposit's sealed one, on the identity's own
 * zero-knowledge drive: opened with the write-only private key, locked with the drive key under the same IV. Only
 * deposits are sent, at the version tag they were read at, and only standard files (the server looks nowhere else);
 * one this device can't open (sealed to an older key) is left out. One file's refusal never fails the others.
 */
export const transformKeyHeaders = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  files: Pick<HomebaseFile, 'fileId' | 'fileMetadata' | 'sharedSecretEncryptedKeyHeader'>[]
): Promise<TransformKeyHeaderResult[]> => {
  const keys = await getZkDriveKey(targetDrive);
  if (!keys?.driveKey || !keys.writeOnlyPrivateKey)
    throw new Error("This device can't open the drive's deposits: it holds no write-only key");
  const { driveKey } = keys;

  const transforms = (
    await Promise.all(
      files.filter(isDeposit).map(async (file) => {
        const fileKey = await openClientLockedKeyHeader(
          file.sharedSecretEncryptedKeyHeader,
          keys
        ).catch(() => undefined);
        return (
          fileKey && {
            fileId: file.fileId,
            versionTag: file.fileMetadata.versionTag,
            keyHeader: await lockZkDriveKeyHeader(fileKey, driveKey),
          }
        );
      })
    )
  ).filter((transform) => !!transform);

  const client = getAxiosClientV2(dotYouClient);
  const results: TransformKeyHeaderResult[] = [];
  for (let i = 0; i < transforms.length; i += MAX_TRANSFORMS_PER_REQUEST) {
    const response = await client.post<{ results: TransformKeyHeaderResult[] }>(
      `/drives/${targetDrive.alias}/files/transform-key-headers`,
      { files: transforms.slice(i, i + MAX_TRANSFORMS_PER_REQUEST) }
    );
    results.push(...response.data.results);
  }
  return results;
};
