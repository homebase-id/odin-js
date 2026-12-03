import { DotYouClient } from '../../../core/DotYouClient';
import {
  GenerateKeyHeader,
  buildDescriptor,
  buildFormData,
  buildManifest,
} from '../../../core/DriveData/Upload/UploadHelpers';
import {
  UploadFileMetadata,
  ThumbnailFile,
  TransferUploadStatus,
  PayloadFile,
} from '../../../core/core';
import { TransitInstructionSet, TransitUploadResult } from '../PeerTypes';
import { hasDebugFlag } from '../../../helpers/BrowserUtil';
import { getRandom16ByteArray } from '../../../helpers/DataUtil';
import { AxiosRequestConfig } from 'axios';
import { getAxiosClientV2 } from '../../../core/DriveData/File/DriveFileHelper';
import { peerDriveRootV2 } from '../PeerRoutesV2';
import { forZkDrive } from '../../../core/DriveData/Upload/DriveFileUploader';
import { NewFileShare, lockNewFileShares } from '../../../core/DriveData/Shares/ShareProvider';

const isDebug = hasDebugFlag();

/// Upload methods
/// The server reads recipients and remote drive from the instructions, so the first ones only stand in for the path
export const uploadFileOverPeer = async (
  dotYouClient: DotYouClient,
  instructions: TransitInstructionSet,
  metadata: UploadFileMetadata,
  payloads?: PayloadFile[],
  thumbnails?: ThumbnailFile[],
  encrypt = true,
  options?: {
    aesKey?: Uint8Array | undefined;
    axiosConfig?: AxiosRequestConfig;
    /** The recipient drive's write-only public key (getDrivePublicKey): a deposit only its owner opens */
    sealTo?: string;
    /** A member's new file on a Private Share drive, shared with their circles (getMemberCircleKey) */
    shareWith?: NewFileShare[];
  }
): Promise<TransitUploadResult | void> => {
  const url = `${peerDriveRootV2(
    instructions.recipients?.[0] ?? dotYouClient.getHostIdentity(),
    instructions.remoteTargetDrive?.alias
  )}/files/send`;

  isDebug &&
    console.debug('request', new URL(`${dotYouClient.getEndpoint()}${url}`).pathname, {
      instructions,
      metadata,
    });

  const remoteDrive = instructions.remoteTargetDrive;
  if (options?.shareWith?.length && !remoteDrive)
    throw new Error('shareWith needs remoteTargetDrive: the shares are bound to its id');

  metadata.isEncrypted = encrypt || !!options?.aesKey;

  const keyHeader = encrypt ? GenerateKeyHeader(options?.aesKey) : undefined;
  let lockedKeyHeader;
  ({ lockedKeyHeader, metadata, payloads } = await forZkDrive(
    undefined,
    keyHeader,
    metadata,
    payloads,
    { sealTo: options?.sealTo }
  ));
  const { systemFileType, ...strippedInstructions } = instructions;

  const manifest = buildManifest(payloads, thumbnails, encrypt);
  const instructionsWithManifest = {
    ...strippedInstructions,
    manifest,
    transferIv: instructions.transferIv || getRandom16ByteArray(),
  };

  const encryptedDescriptor = await buildDescriptor(
    dotYouClient,
    keyHeader,
    instructionsWithManifest,
    metadata,
    lockedKeyHeader,
    options?.shareWith?.length && remoteDrive
      ? await lockNewFileShares(remoteDrive.alias, keyHeader, options.shareWith)
      : undefined
  );

  const data = await buildFormData(
    instructionsWithManifest,
    encryptedDescriptor,
    payloads,
    thumbnails,
    keyHeader,
    manifest
  );

  const client = getAxiosClientV2(dotYouClient, systemFileType, { noSharedSecret: true });

  const config = {
    ...options?.axiosConfig,
    headers: {
      'content-type': 'multipart/form-data',
      ...options?.axiosConfig?.headers,
    },
  };

  const uploadResult = await client
    .post<TransitUploadResult>(url, data, config)
    .then((response) => {
      const recipientStatus = response.data.recipientStatus;
      Object.keys(recipientStatus).forEach((key) => {
        if (recipientStatus[key].toString().toLowerCase() === TransferUploadStatus.EnqueuedFailed) {
          throw new Error(`Recipient ${key} failed to receive file`);
        }
      });

      return response.data;
    })
    .catch((error) => {
      console.error('[odin-js:uploadFileOverPeerUsingKeyHeader]', error);
      throw error;
    });

  isDebug &&
    console.debug(
      'response',
      new URL(`${dotYouClient.getEndpoint()}${url}`).pathname,
      uploadResult
    );

  if (!uploadResult) return;
  uploadResult.keyHeader = keyHeader;
  return uploadResult;
};
