import { hasDebugFlag } from '../../../helpers/BrowserUtil';
import { assertIfDotYouClientIsOwnerOrApp, DotYouClient } from '../../DotYouClient';
import {
  PayloadFile,
  ThumbnailFile,
  KeyHeader,
  EncryptedKeyHeader,
  LocalAppData,
  FileIdFileIdentifier,
  GlobalTransitIdFileIdentifier,
  HomebaseFile,
  TargetDrive,
  SystemFileType,
} from '../File/DriveFileTypes';
import {
  UploadInstructionSet,
  UploadFileMetadata,
  UploadResult,
  UpdateResult,
  UpdateInstructionSet,
  SealToRecipientsOptions,
  PushNotificationOptions,
} from './DriveUploadTypes';
import {
  ClientLockOptions,
  clientLockKeyHeader,
  decryptKeyHeader,
  encryptWithKeyheader,
  sealKeyHeaderForRecipients,
} from '../SecurityHelpers';
import { NewFileShare, lockNewFileShares } from '../Shares/ShareProvider';
import {
  GenerateKeyHeader,
  buildDescriptor,
  buildFormData,
  buildManifest,
  buildUpdateManifest,
  pureUpload,
  pureUploadV2,
  pureUpdateV2,
  pureUpdateOverPeerV2,
} from './UploadHelpers';
import { getAxiosClientV2 } from '../File/DriveFileHelper';
import { getFileHeader, getPayloadBytes, getThumbBytes } from '../File/DriveFileProvider';
import {
  base64ToUint8Array,
  getRandom16ByteArray,
  jsonStringify64,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '../../../helpers/DataUtil';
import { AxiosRequestConfig } from 'axios';
const OdinBlob: typeof Blob =
  (typeof window !== 'undefined' && 'CustomBlob' in window && (window.CustomBlob as typeof Blob)) ||
  Blob;

const isDebug = hasDebugFlag();

/// A client-locked key header for an encrypted file, which then gets no preview thumbnails: the server stores them as sent
export const forZkDrive = async (
  drive: TargetDrive | undefined,
  keyHeader: KeyHeader | undefined,
  metadata: UploadFileMetadata,
  payloads: PayloadFile[] | undefined,
  lock?: ClientLockOptions
) => {
  const lockedKeyHeader = keyHeader && (await clientLockKeyHeader(keyHeader, drive, lock));
  if (!lockedKeyHeader) return { lockedKeyHeader, metadata, payloads };
  return {
    lockedKeyHeader,
    metadata: { ...metadata, appData: { ...metadata.appData, previewThumbnail: undefined } },
    payloads: payloads?.map((payload) => ({ ...payload, previewThumbnail: undefined })),
  };
};

/// Upload methods:
export const uploadFile = async (
  dotYouClient: DotYouClient,
  instructions: UploadInstructionSet,
  metadata: UploadFileMetadata,
  payloads?: PayloadFile[],
  thumbnails?: ThumbnailFile[],
  encrypt = true,
  onVersionConflict?: () => Promise<void | UploadResult> | void,
  options?: {
    axiosConfig?: AxiosRequestConfig;
    aesKey?: Uint8Array | undefined;
    /** Without the drive's key, deposit the new file sealed to the drive's write-only public key */
    sealTo?: string;
    /** Shares the new file with these circles as it is stored (a Private Share drive) */
    shareWith?: NewFileShare[];
  } & SealToRecipientsOptions
): Promise<UploadResult | void> => {
  const drive = instructions.storageOptions?.drive;
  if (!drive) throw new Error('storageOptions.drive is required');

  const overwriteFileId = instructions.storageOptions?.overwriteFileId;
  if (overwriteFileId) {
    if (options?.shareWith?.length)
      throw new Error('shareWith is for a new file: share an existing one with shareFiles');
    return await overwriteFile(
      dotYouClient,
      drive,
      overwriteFileId,
      instructions,
      metadata,
      payloads,
      thumbnails,
      encrypt,
      onVersionConflict,
      options
    );
  }

  isDebug &&
    console.debug(
      'request',
      new URL(`${dotYouClient.getEndpoint()}/drives/${drive.alias}/files`).pathname,
      {
        instructions,
        metadata,
        payloads,
        thumbnails,
      }
    );

  if (metadata.versionTag) {
    console.warn(
      'VersionTag is set but no overwriteFileId is provided. You will run into issues since the uniqueId is not used for the overwrite'
    );
  }

  // Force isEncrypted on the metadata to match the encrypt flag
  metadata.isEncrypted = encrypt || !!options?.aesKey;

  const keyHeader = encrypt ? GenerateKeyHeader(options?.aesKey) : undefined;
  let lockedKeyHeader;
  ({ lockedKeyHeader, metadata, payloads } = await forZkDrive(
    drive,
    keyHeader,
    metadata,
    payloads,
    options
  ));

  const { systemFileType, ...strippedInstructions } = instructions;

  const manifest = buildManifest(payloads, thumbnails, encrypt);
  const instructionsWithManifest = {
    ...strippedInstructions,
    transitOptions: instructions.transitOptions && {
      ...instructions.transitOptions,
      recipientKeyHeaders: await sealKeyHeaderForRecipients(keyHeader, options?.sealToRecipients),
    },
    manifest,
    transferIv: instructions.transferIv || getRandom16ByteArray(),
  };

  // Build package
  const encryptedDescriptor = await buildDescriptor(
    dotYouClient,
    keyHeader,
    instructionsWithManifest,
    metadata,
    lockedKeyHeader,
    options?.shareWith?.length
      ? await lockNewFileShares(drive.alias, keyHeader, options.shareWith)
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

  // Upload
  const uploadResult = await pureUploadV2(
    dotYouClient,
    drive,
    data,
    systemFileType,
    onVersionConflict,
    options?.axiosConfig
  );

  if (!uploadResult) return;
  uploadResult.keyHeader = keyHeader;
  return uploadResult;
};

const overwriteFileOnV1 = async (
  dotYouClient: DotYouClient,
  drive: TargetDrive,
  instructions: UploadInstructionSet,
  metadata: UploadFileMetadata,
  payloads: PayloadFile[] | undefined,
  thumbnails: ThumbnailFile[] | undefined,
  encrypt: boolean,
  onVersionConflict: (() => Promise<void | UploadResult> | void) | undefined,
  options: { axiosConfig?: AxiosRequestConfig; sealTo?: string } | undefined
): Promise<UploadResult | void> => {
  metadata.isEncrypted = encrypt;
  const keyHeader = encrypt ? GenerateKeyHeader() : undefined;
  let lockedKeyHeader;
  ({ lockedKeyHeader, metadata, payloads } = await forZkDrive(
    drive,
    keyHeader,
    metadata,
    payloads,
    options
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
    lockedKeyHeader
  );
  const data = await buildFormData(
    instructionsWithManifest,
    encryptedDescriptor,
    payloads,
    thumbnails,
    keyHeader,
    manifest
  );

  const uploadResult = await pureUpload(
    dotYouClient,
    data,
    systemFileType,
    onVersionConflict,
    options?.axiosConfig
  );
  if (!uploadResult) return;
  uploadResult.keyHeader = keyHeader;
  return uploadResult;
};

/** PATCH keeps the file's ids and key but can't switch encryption, so that switch uses V1's overwrite */
const overwriteFile = async (
  dotYouClient: DotYouClient,
  drive: TargetDrive,
  fileId: string,
  instructions: UploadInstructionSet,
  metadata: UploadFileMetadata,
  payloads: PayloadFile[] | undefined,
  thumbnails: ThumbnailFile[] | undefined,
  encrypt: boolean,
  onVersionConflict: (() => Promise<void | UploadResult> | void) | undefined,
  options: Parameters<typeof uploadFile>[7]
): Promise<UploadResult | void> => {
  // Payloads encrypted with a caller's key could not be read under the file's own key, which PATCH requires
  if (options?.aesKey)
    throw new Error('An overwrite cannot take an aesKey: it keeps the key of the file');

  const { systemFileType, transitOptions } = instructions;
  const existing = await getFileHeader(dotYouClient, drive, fileId, {
    decrypt: false,
    systemFileType,
  });
  if (!existing) throw new Error(`The file to overwrite was not found: ${fileId}`);

  if (existing.fileMetadata.isEncrypted !== encrypt) {
    if (encrypt && Object.keys(options?.sealToRecipients ?? {}).length)
      throw new Error(
        'An overwrite that encrypts a file cannot be sealed for recipients: V1 takes no keys of theirs'
      );
    // PATCH can't switch encryption, and deleting then re-creating loses the file if the upload fails
    return await overwriteFileOnV1(
      dotYouClient,
      drive,
      instructions,
      metadata,
      payloads,
      thumbnails,
      encrypt,
      onVersionConflict,
      options
    );
  }

  const keyHeader = encrypt
    ? await decryptKeyHeader(dotYouClient, existing.sharedSecretEncryptedKeyHeader, drive)
    : undefined;

  const toDeletePayloads = (existing.fileMetadata.payloads ?? [])
    .filter((existingPayload) => !payloads?.some((payload) => payload.key === existingPayload.key))
    .map((existingPayload) => ({ key: existingPayload.key }));

  const versionTag = metadata.versionTag ?? existing.fileMetadata.versionTag;
  const result = await patchFile(
    dotYouClient,
    keyHeader,
    {
      file: { fileId, targetDrive: drive },
      versionTag,
      locale: 'local',
      systemFileType,
      transferIv: instructions.transferIv,
      recipients:
        transitOptions && 'recipients' in transitOptions ? transitOptions.recipients : undefined,
    },
    {
      ...metadata,
      isEncrypted: encrypt,
      versionTag,
    },
    payloads,
    thumbnails,
    toDeletePayloads,
    onVersionConflict,
    options
  );

  if (!result) return;
  return { ...result, file: result.file ?? { fileId, targetDrive: drive }, keyHeader };
};

export const patchFile = async (
  dotYouClient: DotYouClient,
  keyHeader: EncryptedKeyHeader | KeyHeader | undefined,
  instructions: UpdateInstructionSet,
  metadata: UploadFileMetadata,
  payloads?: PayloadFile[],
  thumbnails?: ThumbnailFile[],
  toDeletePayloads?: { key: string }[],
  onVersionConflict?: () => Promise<void | UpdateResult> | void,
  options?: {
    axiosConfig?: AxiosRequestConfig;
  } & ClientLockOptions &
    SealToRecipientsOptions
): Promise<UpdateResult | void> => {
  // A peer update has no local file: V2 names it by global transit id on its one recipient
  const localFile = instructions.locale === 'local' ? instructions.file : undefined;
  const peerRecipient = instructions.recipients?.[0];
  if (!localFile && (instructions.recipients?.length !== 1 || !peerRecipient))
    throw new Error('A peer update needs exactly one recipient');

  isDebug &&
    console.debug(
      'request',
      localFile
        ? new URL(
            `${dotYouClient.getEndpoint()}/drives/${localFile.targetDrive.alias}/files/${localFile.fileId}`
          ).pathname
        : `peer update on ${peerRecipient}`,
      {
        instructions,
        metadata,
        payloads,
        thumbnails,
        toDeletePayloads,
      }
    );

  let decryptedKeyHeader =
    keyHeader && 'encryptionVersion' in keyHeader
      ? await decryptKeyHeader(dotYouClient, keyHeader, localFile?.targetDrive)
      : keyHeader;

  // A new IV, on a copy: the caller's header still decrypts the file's current content
  if (decryptedKeyHeader)
    decryptedKeyHeader = { ...decryptedKeyHeader, iv: getRandom16ByteArray() };

  // Only the identity's own drives: a peer's drive of the same alias isn't one of them
  let lockedKeyHeader;
  ({ lockedKeyHeader, metadata, payloads } = await forZkDrive(
    localFile?.targetDrive,
    decryptedKeyHeader,
    metadata,
    payloads,
    options
  ));

  const { systemFileType, ...strippedInstructions } = instructions;

  const manifest = buildUpdateManifest(
    payloads,
    toDeletePayloads,
    thumbnails,
    !!decryptedKeyHeader
  );
  const instructionsWithManifest = {
    ...strippedInstructions,
    recipientKeyHeaders: await sealKeyHeaderForRecipients(
      decryptedKeyHeader,
      options?.sealToRecipients
    ),
    manifest,
    transferIv: instructions.transferIv || getRandom16ByteArray(),
  };

  // Build package
  const encryptedDescriptor = await buildDescriptor(
    dotYouClient,
    decryptedKeyHeader,
    instructionsWithManifest,
    metadata,
    lockedKeyHeader
  );

  const data = await buildFormData(
    instructionsWithManifest,
    encryptedDescriptor,
    payloads,
    thumbnails,
    decryptedKeyHeader,
    manifest
  );

  // Upload
  const updateResult = localFile
    ? await pureUpdateV2(
        dotYouClient,
        localFile,
        data,
        systemFileType,
        onVersionConflict,
        options?.axiosConfig
      )
    : await pureUpdateOverPeerV2(
        dotYouClient,
        peerRecipient as string,
        instructions.file as GlobalTransitIdFileIdentifier,
        data,
        systemFileType,
        onVersionConflict,
        options?.axiosConfig
      );

  if (!updateResult) return;
  return updateResult;
};

/** Again to somebody whose server refused it (say, sealed to a key their drive no longer has), or to somebody new */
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
  const keyHeader =
    file.fileMetadata.isEncrypted && options?.sealToRecipients
      ? await decryptKeyHeader(dotYouClient, file.sharedSecretEncryptedKeyHeader, targetDrive)
      : undefined;

  const request = {
    recipients,
    recipientKeyHeaders: await sealKeyHeaderForRecipients(keyHeader, options?.sealToRecipients),
    useAppNotification: !!options?.appNotificationOptions,
    appNotificationOptions: options?.appNotificationOptions,
  };
  const response = await getAxiosClientV2(dotYouClient, options?.systemFileType).post<
    Pick<UploadResult, 'recipientStatus'>
  >(`/drives/${targetDrive.alias}/files/${file.fileId}/send`, request, options?.axiosConfig);
  return response.data;
};

export const reUploadFile = async (
  dotYouClient: DotYouClient,
  instructions: UploadInstructionSet,
  metadata: UploadFileMetadata,
  encrypt: boolean,
  axiosConfig?: AxiosRequestConfig
) => {
  const targetDrive = instructions.storageOptions?.drive;
  const fileId = instructions.storageOptions?.overwriteFileId;
  if (!targetDrive) throw new Error('storageOptions.drive is required');
  if (!fileId) throw new Error('storageOptions.overwriteFileId is required');

  const header = await getFileHeader(dotYouClient, targetDrive, fileId);

  const payloads: PayloadFile[] = [];
  const thumbnails: ThumbnailFile[] = [];

  const existingPayloads = header?.fileMetadata.payloads;
  for (let i = 0; existingPayloads && i < existingPayloads.length; i++) {
    const existingPayload = existingPayloads[i];
    const payloadData = await getPayloadBytes(
      dotYouClient,
      targetDrive,
      fileId,
      existingPayload.key,
      { decrypt: true }
    );
    if (!payloadData) continue;

    payloads.push({
      key: existingPayload.key,
      payload: new OdinBlob([payloadData.bytes], { type: existingPayload.contentType }),
    });

    const existingThumbnails = existingPayload.thumbnails;
    for (let j = 0; j < existingThumbnails.length; j++) {
      const existingThumbnail = existingThumbnails[j];
      const thumbnailData = await getThumbBytes(
        dotYouClient,
        targetDrive,
        fileId,
        existingPayload.key,
        existingThumbnail.pixelWidth,
        existingThumbnail.pixelHeight,
        {}
      );
      if (thumbnailData)
        thumbnails.push({
          key: existingPayload.key,
          payload: new OdinBlob([thumbnailData.bytes], {
            type: existingThumbnail.contentType,
          }),
          pixelWidth: existingThumbnail.pixelWidth,
          pixelHeight: existingThumbnail.pixelHeight,
        });
    }
  }

  return await uploadFile(
    dotYouClient,
    instructions,
    metadata,
    payloads,
    thumbnails,
    encrypt,
    undefined,
    {
      axiosConfig,
    }
  );
};

export interface LocalMetadataUploadResult {
  newLocalVersionTag: string;
}

export const uploadLocalMetadataTags = async (
  dotYouClient: DotYouClient,
  file: FileIdFileIdentifier,
  localAppData: LocalAppData,
  onVersionConflict?: () => Promise<void | LocalMetadataUploadResult> | void
) => {
  assertIfDotYouClientIsOwnerOrApp(dotYouClient);
  const axiosClient = dotYouClient.createAxiosClient();

  return await axiosClient
    .patch<LocalMetadataUploadResult>(
      `/drives/${file.targetDrive.alias}/files/${file.fileId}/update-local-metadata-tags`,
      {
        localVersionTag: localAppData.versionTag,
        tags: localAppData.tags,
      }
    )
    .then((response) => response.data)
    .catch((error) => {
      if (error.response?.data?.errorCode === 'versionTagMismatch') {
        if (!onVersionConflict) {
          console.warn('VersionTagMismatch, to avoid this, add an onVersionConflict handler');
        } else {
          return onVersionConflict();
        }
      }

      if (error.response?.status === 400)
        console.error('[odin-js:uploadLocalMetadataTags]', error.response?.data);
      else console.error('[odin-js:uploadLocalMetadataTags]', error);
      throw error;
    });
};

export const uploadLocalMetadataContent = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  file: HomebaseFile<unknown, unknown>,
  localAppData: LocalAppData<unknown>,
  onVersionConflict?: () => Promise<void | LocalMetadataUploadResult> | void
) => {
  assertIfDotYouClientIsOwnerOrApp(dotYouClient);
  const axiosClient = dotYouClient.createAxiosClient();

  const decryptedKeyHeader = file.sharedSecretEncryptedKeyHeader
    ? await decryptKeyHeader(dotYouClient, file.sharedSecretEncryptedKeyHeader, targetDrive)
    : undefined;

  if (file.fileMetadata.isEncrypted && !decryptedKeyHeader) {
    throw new Error('Missing keyHeader for encrypted file');
  }

  const keyHeader: KeyHeader | undefined =
    file.fileMetadata.isEncrypted && decryptedKeyHeader
      ? {
          aesKey: decryptedKeyHeader.aesKey,
          iv: (localAppData.iv && base64ToUint8Array(localAppData.iv)) || getRandom16ByteArray(),
        }
      : undefined;

  const ivToSend = (keyHeader?.iv && uint8ArrayToBase64(keyHeader.iv)) || undefined;
  const encryptedContent =
    keyHeader && localAppData.content
      ? uint8ArrayToBase64(
          await encryptWithKeyheader(
            stringToUint8Array(
              typeof localAppData.content === 'string'
                ? localAppData.content
                : jsonStringify64(localAppData.content)
            ),
            keyHeader
          )
        )
      : localAppData.content;

  return await axiosClient
    .patch<LocalMetadataUploadResult>(
      `/drives/${targetDrive.alias}/files/${file.fileId}/update-local-metadata-content`,
      {
        iv: ivToSend,
        localVersionTag: localAppData.versionTag,
        content: encryptedContent,
      }
    )
    .then((response) => response.data)
    .catch((error) => {
      if (error.response?.data?.errorCode === 'versionTagMismatch') {
        if (!onVersionConflict) {
          console.warn('VersionTagMismatch, to avoid this, add an onVersionConflict handler');
        } else {
          return onVersionConflict();
        }
      }

      if (error.response?.status === 400)
        console.error('[odin-js:uploadLocalMetadataContent]', error.response?.data);
      else console.error('[odin-js:uploadLocalMetadataContent]', error);
      throw error;
    });
};
