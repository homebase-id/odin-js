// DotYouClient
export * from './constants';
export * from './DotYouClient';

import { encryptUrl, encryptData, buildIvFromQueryString } from './InterceptionEncryptionUtil';
export type { SharedSecretEncryptedPayload } from './InterceptionEncryptionUtil';
export const InterceptionEncryptionUtil = {
  encryptUrl,
  encryptData,
  buildIvFromQueryString,
};

// SecurityData
export * from './SecurityData/SecurityTypes';
export * from './SecurityData/SecurityProvider';

// DriveData
export * from './DriveData/Drive/DriveProvider';
export * from './DriveData/Drive/DriveTypes';

export * from './DriveData/File/DriveFileManager';
export * from './DriveData/File/DriveFileProvider';
export * from './DriveData/File/DriveFileByUniqueIdProvider';
export * from './DriveData/File/DriveFileByGlobalTransitIdProvider';
export * from './DriveData/File/DriveFileTypes';

export * from './DriveData/Query/DriveQueryService';
export * from './DriveData/Query/DriveQueryTypes';

export * from './DriveData/Upload/DriveFileUploader';
export { GenerateKeyHeader } from './DriveData/Upload/UploadHelpers';
export * from './DriveData/Upload/DriveUploadTypes';

export {
  clearZkKeys,
  decryptJsonContent,
  decryptKeyHeader,
  getZkDriveKey,
  isClientLocked,
  isDeposit,
  isSealedKeyHeader,
  lockZkDriveKeyHeader,
  openClientLockedKeyHeader,
  refreshZkDriveKeys,
  saveZkAppKey,
  setZkKeyStorage,
} from './DriveData/SecurityHelpers';
export type { ClientLockKeys, ClientLockOptions, ZkKeyStorage } from './DriveData/SecurityHelpers';
export type { PayloadFileHeader } from './DriveData/File/DriveFileHelper';
export * from './DriveData/Shares/ShareKeys';
export * from './DriveData/Shares/ShareProvider';

// WebsocketData
export * from './WebsocketData/WebsocketProvider';
export * from './WebsocketData/WebsocketTypes';

// Reactions
export * from './ReactionData/GroupReactionService';
export * from './ReactionData/ReactionService';

// Notifications
export * from './NotificationData/PushNotificationsService';

// ErrorHandling
export * from './ErrorHandling/KnownErrors';
