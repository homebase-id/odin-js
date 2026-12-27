import { DriveGrant } from '../../network/circle/CircleDataTypes';
import { PermissionSet } from '../DriveData/Drive/DriveTypes';

export interface SecurityCaller {
  odinId?: string;
  securityLevel: 'connected' | 'anonymous' | 'owner' | undefined;
  isGrantedConnectedIdentitiesSystemCircle?: boolean;
}

export interface PermissionGroup {
  driveGrants: DriveGrant[];
  permissionSet: PermissionSet;
}

export interface PermissionContext {
  permissionGroups: PermissionGroup[];
  // An app's copy of the identity's signing private key (PKCS8), locked with the app's zero-knowledge key; only
  // for an app that may sign documents and has its copy
  zkAppKeyEncryptedSigningPrivateKey?: string | null;
}

export interface SecurityContex {
  caller: SecurityCaller;
  permissionContext: PermissionContext;
}
