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
  // Only for an app that may sign documents and has its copy: the signing private key locked with the app's key
  zkAppKeyEncryptedSigningPrivateKey?: string;
}

export interface SecurityContex {
  caller: SecurityCaller;
  permissionContext: PermissionContext;
}
