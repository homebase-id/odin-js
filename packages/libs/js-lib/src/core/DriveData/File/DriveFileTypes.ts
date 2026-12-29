import type { ShareRow } from '../Shares/ShareProvider';

export type SystemFileType = 'Standard' | 'Comment';

export interface FileMetadata<T = string, L = string> {
  created: number;
  updated: number;
  transitCreated?: number;
  transitUpdated?: number;

  globalTransitId?: string;
  isEncrypted: boolean;
  originalAuthor: string;
  senderOdinId: string;
  appData: AppFileMetaData<T>;
  reactionPreview?: ReactionPreview;
  localAppData?: LocalAppData<L>;
  versionTag: string;
  dataSource?: {
    identity: string,
    driveId: string,
    payloadsAreRemote: boolean
  } | undefined
  payloads?: PayloadDescriptor[];
}

export interface LocalAppData<L = string> {
  versionTag?: string;
  iv?: string;
  content?: L;
  tags?: string[];
}

export interface AccessControlList {
  requiredSecurityGroup: SecurityGroupType;
  circleIdList?: string[] | null;
  odinIdList?: string[] | null;
}

export enum SecurityGroupType {
  Anonymous = 'anonymous',
  Authenticated = 'authenticated',
  Connected = 'connected',
  AutoConnected = 'autoconnected',
  // ConfirmConnected = 'confirmconnected', // Attempted to rename to this.. But failed on the BE
  Owner = 'owner',
}

export enum TransferStatus {
  None = 'none',
  Delivered = 'delivered',
  RecipientIdentityReturnedAccessDenied = 'recipientidentityreturnedaccessdenied',
  SourceFileDoesNotAllowDistribution = 'sourcefiledoesnotallowdistribution',
  RecipientServerNotResponding = 'recipientservernotresponding',
  RecipientIdentityReturnedServerError = 'recipientidentityreturnedservererror',
  RecipientIdentityOutOfStorage = 'recipientidentityoutofstorage',
  RecipientIdentityReturnedBadRequest = 'recipientidentityreturnedbadrequest',
  RecipientIdentityReturnedVersionTagMismatch = 'recipientidentityreturnedversiontagmismatch',
  RecipientIdentityReturnedInvalidKeyHeader = 'recipientidentityreturnedinvalidkeyheader',
  RecipientIdentityReturnedSealedToUnknownKey = 'recipientidentityreturnedsealedtounknownkey',
  RecipientKeysUnavailable = 'recipientkeysunavailable',
  RecipientIdentityReturnedFileDeleted = 'recipientidentityreturnedfiledeleted',
  UnknownServerError = 'unknownservererror',
  SendingServerTooManyAttempts = 'sendingservertoomanyattempts',
}

// RecipientIdentityReturnedFileDeleted is left out: they got it and deleted it, so there is nothing to send again.
// RecipientIdentityOutOfStorage is left out on purpose: the server keeps the item in the outbox and
// delivers it once the recipient has room, so that recipient is waiting, not failed
export const FailedTransferStatuses = [
  TransferStatus.RecipientIdentityReturnedAccessDenied,
  TransferStatus.SourceFileDoesNotAllowDistribution,
  TransferStatus.RecipientServerNotResponding,
  TransferStatus.RecipientIdentityReturnedServerError,
  TransferStatus.RecipientIdentityReturnedBadRequest,
  TransferStatus.RecipientIdentityReturnedVersionTagMismatch,
  TransferStatus.RecipientIdentityReturnedInvalidKeyHeader,
  TransferStatus.RecipientIdentityReturnedSealedToUnknownKey,
  TransferStatus.RecipientKeysUnavailable,
  TransferStatus.UnknownServerError,
  TransferStatus.SendingServerTooManyAttempts,
];

export interface RecipientTransferSummary {
  totalInOutbox: number;
  totalFailed: number;
  totalDelivered: number;
  totalReadByRecipient: number;
}

export interface ServerMetaData {
  doNotIndex: boolean;
  allowDistribution: boolean;
  accessControlList: AccessControlList;
  originalRecipientCount?: number;
  transferHistory?: {
    summary: RecipientTransferSummary;
  };
}

export interface RecipientTransferHistory {
  recipient: string;
  lastUpdated: number;
  latestTransferStatus: TransferStatus;
  isInOutbox: boolean;
  latestSuccessfullyDeliveredVersionTag: string | null;
  isReadByRecipient: boolean;
}

export interface TransferHistory {
  originalRecipientCount: number;
  history: {
    request: {
      pageNumber: number;
      pageSize: number;
    };
    totalPages: number;
    results: RecipientTransferHistory[];
  };
}

export interface ImageSize {
  pixelHeight: number;
  pixelWidth: number;
}

// Thumb that gets embedded; E.g: previewThumbnail
export interface EmbeddedThumb extends ImageSize {
  contentType: ContentType;
  content: string;
}

// Thumb that gets appended; E.g: additionalThumbnails
export interface ThumbnailFile extends ImageSize {
  key: string;
  payload: File | Blob;
  skipEncryption?: boolean;
}

// What each value is over: docs/payload-hashes.md in odin-core
export interface PayloadHash {
  algorithm: 'blake3' | 'sha256';
  storedHash: Uint8Array;
  contentHash: Uint8Array;
}

export interface BasePayloadFile {
  key: string;
  payload: File | Blob;
  previewThumbnail?: EmbeddedThumb;
  descriptorContent?: string;
  skipEncryption?: boolean;
  hash?: PayloadHash;
}

export interface PayloadFileWithRegularEncryption extends BasePayloadFile {
  skipEncryption?: false | undefined;
}

export interface PayloadFileWithManualEncryption extends BasePayloadFile {
  // Options to skip encryption for payloads and hav it handled outside
  skipEncryption: true;
  iv: Uint8Array;
}

export type PayloadFile = PayloadFileWithRegularEncryption | PayloadFileWithManualEncryption;

type None = 0;
type Archived = 1;
type Removed = 2;

export type ArchivalStatus = None | Archived | Removed | number;

export interface AppFileMetaData<T = string> {
  fileType: number;
  dataType: number;
  groupId?: string;
  userDate?: number;
  tags?: string[];
  uniqueId?: string;
  content: T;
  previewThumbnail?: EmbeddedThumb;
  archivalStatus?: ArchivalStatus;
}

interface BaseFileIdentifier {
  targetDrive: TargetDrive;
}

export interface FileIdFileIdentifier extends BaseFileIdentifier {
  fileId: string;
}

export interface GlobalTransitIdFileIdentifier extends BaseFileIdentifier {
  globalTransitId: string;
}

export interface UniqueIdFileIdentifier extends BaseFileIdentifier {
  uniqueId: string;
}

export type FileIdentifier =
  | FileIdFileIdentifier
  | GlobalTransitIdFileIdentifier
  | UniqueIdFileIdentifier;

export type ImageContentType =
  | 'image/webp'
  | 'image/png'
  | 'image/bmp'
  | 'image/jpeg'
  | 'image/gif'
  | 'image/svg+xml';

export type ContentType = ImageContentType | string;

export interface TargetDrive {
  alias: string;
  type: string;
}

export interface PayloadDescriptor {
  key: string;
  descriptorContent: string | undefined;
  contentType: ContentType;
  bytesWritten: number;
  lastModified: number;
  thumbnails: ThumbnailDescriptor[];
  previewThumbnail: EmbeddedThumb | undefined;
  iv: Uint8Array | undefined;
}

export interface ThumbnailDescriptor extends ImageSize {
  contentType: ContentType;
}

export interface UploadPayloadDescriptor {
  payloadKey: string;
  descriptorContent: string | undefined;
  thumbnails?: UploadThumbnailDescriptor[];
  previewThumbnail?: EmbeddedThumb;
  contentType: ContentType;
  iv: Uint8Array | undefined;
  hash?: PayloadHash;
}

interface AppendPayloadInstruction extends UploadPayloadDescriptor {
  payloadUpdateOperationType: 'appendOrOverwrite';
}

interface DeletePayloadInstruction extends Partial<UploadPayloadDescriptor> {
  payloadUpdateOperationType: 'deletePayload';
}

export type UpdatePayloadInstruction = AppendPayloadInstruction | DeletePayloadInstruction;

export interface UploadThumbnailDescriptor extends ImageSize {
  thumbnailKey: string;
}

// Management of media files; New uploads and existing payloadDescriptor
export interface MediaFile {
  fileId?: string | undefined;
  key: string;
  contentType: ContentType;
}

export interface NewMediaFile {
  key?: string;
  file: File | Blob;
  thumbnail?: ThumbnailFile;
}

export interface KeyHeader {
  iv: Uint8Array;
  aesKey: Uint8Array;
}

export interface EncryptedKeyHeader {
  encryptionVersion: number;
  /** 11 (or 'aes' as the identity server returns it); client-locked: 12/'sealed' (a deposit) or 13/'zkDrive' (SecurityHelpers.openClientLockedKeyHeader); a member's 14/'share' */
  type: number | string;
  iv: Uint8Array;
  encryptedAesKey: Uint8Array;
}

interface BaseHomebaseFile<T = string, L = string> {
  fileId: string;

  fileSystemType: SystemFileType;

  fileMetadata: FileMetadata<T, L>;
  sharedSecretEncryptedKeyHeader: EncryptedKeyHeader;
  serverMetadata: ServerMetaData | undefined;
  /** A member's shares of the file, the one its key header is from first */
  shares?: ShareRow[];
}

export interface HomebaseFile<T = string, L = string> extends BaseHomebaseFile<T, L> {
  fileState: 'active';
}

export interface DeletedHomebaseFile<T = string, L = string> extends BaseHomebaseFile<T, L> {
  fileState: 'deleted';
}

export interface NewHomebaseFile<T = string, L = string>
  extends Omit<Partial<BaseHomebaseFile<T>>, 'fileMetadata' | 'serverMetadata'> {
  fileMetadata: NewFileMetadata<T, L>;
  serverMetadata: Omit<ServerMetaData, 'doNotIndex' | 'allowDistribution'> | undefined;
}

export interface NewFileMetadata<T = string, L = string>
  extends Omit<Partial<FileMetadata<T, L>>, 'appData' | 'payloads'> {
  appData: NewAppFileMetaData<T>;
  payloads?: NewPayloadDescriptor[];
}

export interface NewAppFileMetaData<T = string> extends Partial<AppFileMetaData<T>> {
  content: T;
}

export interface NewPayloadDescriptor extends Partial<PayloadDescriptor> {
  pendingFile?: File | Blob;
  pendingFileUrl?: string;
  uploadProgress?: { phase?: string; progress?: number };
}

export interface ReactionPreview {
  comments: {
    created: number;
    updated: number;
    fileId: string;
    isEncrypted: boolean;
    odinId: string;
    content: string;
    reactions: { key: string; count: string; reactionContent: string }[];
  }[];
  reactions: Record<string, { key: string; count: string; reactionContent: string }>;
  totalCommentCount: number;
}

export interface ReactionBase {
  authorOdinId?: string;
  body: string;
}

export interface CommentReaction extends ReactionBase {
  bodyAsRichText?: RichText;
  mediaPayloadKey?: string;
}

export type EmojiReaction = ReactionBase;

export type RichTextNode = {
  type?: string;
  id?: string;
  value?: string;
  text?: string;
  children?: RichTextNode[];
};
export type RichText = RichTextNode[];
