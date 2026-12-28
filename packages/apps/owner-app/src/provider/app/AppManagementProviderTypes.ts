import {
  CreateDriveRequest,
  DriveSharingModel,
  PermissionedDrive,
  PermissionSet,
} from '@homebase-id/js-lib/core';
import { CircleGrantOn, DriveGrant } from '@homebase-id/js-lib/network';

export interface AppClientRegistration {
  appId: string;
  accessRegistrationClientType: string;
  accessRegistrationId: string;
  created: number;
  friendlyName: string;
  isRevoked: boolean;
  /**
   * Whether the device was handed the app's current zero-knowledge key: one that wasn't sees the app's
   * zero-knowledge drives as empty until it signs in again. Not served by older identity hosts.
   */
  holdsZkAppKey?: boolean;
}

export interface GetAppRequest {
  /** @format uuid */
  appId: string;
}

/** Indicates a set of permissions being requested */
export interface PermissionSetGrantRequest {
  /** Permission set being requested */
  permissionSet?: PermissionSet;

  /** The list of drives that the circles should receive access on */
  drives?: DriveGrantRequest[] | null;
}

export interface AppRegistrationRequest {
  /** @format uuid */
  appId: string;
  name: string | null;

  /**
   * The app half of `/apps/{appSlug}/drives/{driveSlug}`. Required: an app names itself, the server
   * does not guess. A slug is immutable once written, and registration is first-come — a slug
   * another app already holds is refused rather than silently changed.
   */
  appSlug: string;

  corsHostName?: string;
  permissionSet?: PermissionSet;

  /** The list of drives of which this app should receive access */
  drives?: DriveGrantRequest[] | null;

  /** The list of circles that should receive access on this app */
  authorizedCircles?: string[];

  /** Permissions granted to members of the AuthorizedCircles */
  circleMemberPermissionGrant?: PermissionSetGrantRequest;

  /**
   * Circles the app declared (`ac`), created with it and owned by it (odin-core #1939). Optional.
   * Each may grant only what this registration grants the app; the server refuses the whole
   * install otherwise.
   */
  circles?: AppCircleDeclaration[];

  /** Made by the server with the app, in the same call, as a grant needs its drive (odin-core OwnDrives). */
  ownDrives?: CreateDriveRequest[];
}

/** One circle an app declared in its install request. Mirrors CreateAppCircleRequest in odin-core. */
export interface AppCircleDeclaration {
  slug: string;
  name: string;
  description?: string;
  emoji?: string;
  driveGrants: DriveGrantRequest[];
  permissions: PermissionSet;
  grantOn?: CircleGrantOn;
  id?: string;
}

export interface DriveGrantRequest {
  permissionedDrive: PermissionedDrive;
  driveMeta?: {
    name: string;
    description: string;
    allowAnonymousReads?: boolean;
    allowSubscriptions?: boolean;
    attributes?: { [key: string]: string };
    blockEnumeration?: boolean;
    ownerOnly?: boolean;
    requirePayloadHashes?: boolean;

    /**
     * The drive half of `/apps/{appSlug}/drives/{driveSlug}`, declared by the app asking for the
     * drive. Required to be stated, but `undefined` is legitimate for a runtime instance drive (one
     * per channel, community or profile): there `getCreateDriveRequest` derives the slug from `name`, unique
     * against the slugs the owning app's drives already hold -- the server derives nothing. The slug
     * is immutable once written, so a supplied one is permanent -- and a slug this app already uses
     * is refused rather than silently changed.
     */
    driveSlug: string | undefined;

    /**
     * The readable form of the drive's type, shared by every drive of that type. Required: an app
     * asking for a drive always knows what kind of drive it is asking for, and a missing one here is
     * a malformed request rather than something to guess at.
     */
    driveTypeSlug: string;

    /**
     * What the drive is created as when the owner doesn't have it yet (`sm`): 'private' or
     * 'selectiveShare' makes it zero knowledge from the start (odin-core
     * docs/zero-knowledge-drive-api-plan.md, step 4). Absent means Server Share (`collaborative`).
     */
    sharingModel?: DriveSharingModel;
  };
}

export interface TargetDrive {
  alias: string;
  type: string;
}

export interface RedactedAppRegistration {
  appId: string;

  /**
   * The app's wire address. Only served by identity hosts that have the AppSlug column;
   * older hosts omit it entirely, so treat it as optional.
   */
  appSlug?: string | null;

  name: string;
  created: number;

  /** Last change to the app's grant. Served as RedactedAppRegistration.Modified. */
  modified?: number;

  corsHostName?: string;
  isRevoked: boolean;
  /** A core app (the server's name for it is still isBuiltIn): it can be neither revoked nor uninstalled. */
  isBuiltIn?: boolean;
  grant: RedactedExchangeGrant;
  circleMemberPermissionSetGrantRequest: {
    permissionSet: PermissionSet;
    drives: DriveGrant[];
  };
  authorizedCircles: string[];
}

export interface RedactedExchangeGrant {
  isRevoked: boolean;
  permissionSet: PermissionSet;
  driveGrants: DriveGrant[];

  /** Whether the grant carries an ICR key, i.e. the app can act over peer connections. */
  hasIcrKey?: boolean;
}

export enum PermissionFlags {
  None = 0,

  ReadConnections = 10,

  ReadConnectionRequests = 30,

  ReadCircleMembers = 50,
}

export interface PermissionUpdateRequest {
  appId: string;
  permissionSet: PermissionSet;
  drives: DriveGrant[];
}
