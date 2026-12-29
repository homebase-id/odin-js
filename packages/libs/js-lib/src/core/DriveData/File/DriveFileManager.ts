import { AxiosRequestConfig } from 'axios';
import { assertIfDefined } from '../../../helpers/DataUtil';
import { DotYouClient } from '../../DotYouClient';
import { getAxiosClientV2 } from './DriveFileHelper';
import { EncryptedKeyHeader, HomebaseFile, SystemFileType } from './DriveFileTypes';
import { TargetDrive } from './DriveFileTypes';
import {
  decryptKeyHeader,
  getZkDriveKey,
  isDeposit,
  lockZkDriveKeyHeader,
  openClientLockedKeyHeader,
  sealKeyHeaderForRecipients,
} from '../SecurityHelpers';
import {
  PushNotificationOptions,
  SealToRecipientsOptions,
  UploadResult,
} from '../Upload/DriveUploadTypes';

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
  keyHeader: EncryptedKeyHeader | null;
  /** versionTagMismatch: changed since read, transform it on its next read; notSealed: another device did it */
  errorCode: string | null;
}

const MAX_TRANSFORMS_PER_REQUEST = 1000;

/** Re-locks deposits with the drive key; standard files only, as the server looks nowhere else. One sealed to an older key is left out */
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

/**
 * Again to somebody whose server refused it (say, sealed to a key their drive no longer has), or to somebody new. Give
 * the file as just read: the server refuses keys sealed under the IV of an older version
 */
export const sendStoredFile = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  file: Pick<HomebaseFile, 'fileId' | 'fileMetadata' | 'sharedSecretEncryptedKeyHeader'>,
  recipients: string[],
  options?: {
    appNotificationOptions?: PushNotificationOptions;
    systemFileType?: SystemFileType;
    axiosConfig?: AxiosRequestConfig;
  } & SealToRecipientsOptions
): Promise<Pick<UploadResult, 'recipientStatus'>> => {
  const { appNotificationOptions, systemFileType, axiosConfig, sealToRecipients } = options ?? {};
  // The server refuses the whole send for a key of anybody who isn't a recipient
  const publicKeys =
    sealToRecipients &&
    Object.fromEntries(
      Object.entries(sealToRecipients).filter(([odinId]) =>
        recipients.some((recipient) => recipient.toLowerCase() === odinId.toLowerCase())
      )
    );
  const keyHeader =
    file.fileMetadata.isEncrypted && publicKeys
      ? await decryptKeyHeader(dotYouClient, file.sharedSecretEncryptedKeyHeader, targetDrive)
      : undefined;

  const request = {
    recipients,
    recipientKeyHeaders: await sealKeyHeaderForRecipients(keyHeader, publicKeys),
    useAppNotification: !!appNotificationOptions,
    appNotificationOptions,
  };
  return getAxiosClientV2(dotYouClient, systemFileType)
    .post<Pick<UploadResult, 'recipientStatus'>>(
      `/drives/${targetDrive.alias}/files/${file.fileId}/send`,
      request,
      axiosConfig
    )
    .then((response) => response.data);
};
