import { DriveDefinition, ZeroKnowledgeSharingModel } from './DriveTypes';
import { makeZkDriveKeys, ZkConvertDriveRequest } from '../../../auth/providers/ZeroKnowledgeKeys';
import { ApiType, DotYouClient } from '../../DotYouClient';
import {
  assertIfDefined,
  assertValidSlug,
  deriveUniqueDriveSlug,
  drivesEqual,
  hasDebugFlag,
  stringGuidsEqual,
  stringifyToQueryParams,
} from '../../../helpers/helpers';
import { PagedResult, PagingOptions, TargetDrive } from '../../core';

export const TRANSIENT_TEMP_DRIVE_ALIAS = '90f5e74ab7f9efda0ac298373a32ad8c';
const isDebug = hasDebugFlag();

export const getDrives = async (
  dotYouClient: DotYouClient,
  params: PagingOptions
): Promise<PagedResult<DriveDefinition>> => {
  const client = dotYouClient.createAxiosClient();

  return client.post<PagedResult<DriveDefinition>>('/drive-management', params).then((response) => {
    return {
      ...response.data,
      results: isDebug
        ? response?.data?.results
        : response?.data?.results?.filter(
            (drive) => !stringGuidsEqual(drive.targetDriveInfo.alias, TRANSIENT_TEMP_DRIVE_ALIAS)
          ),
    };
  });
};

//returns all drives for a given type
export const getDrivesByType = async (
  dotYouClient: DotYouClient,
  type: string,
  pageNumber: number,
  pageSize: number
): Promise<PagedResult<DriveDefinition>> => {
  const client = dotYouClient.createAxiosClient();

  if (dotYouClient.getType() === ApiType.Owner) {
    const params = { driveType: type, pageNumber, pageSize };
    return client
      .get<PagedResult<DriveDefinition>>('/drive-management/type?' + stringifyToQueryParams(params))
      .then((response) => {
        return {
          ...response.data,
          results: isDebug
            ? response?.data?.results
            : response?.data?.results?.filter(
                (drive) =>
                  !stringGuidsEqual(drive.targetDriveInfo.alias, TRANSIENT_TEMP_DRIVE_ALIAS)
              ),
        };
      });
  } else {
    const params = { type, pageNumber, pageSize };
    return client.get('/drives?' + stringifyToQueryParams(params)).then((response) => {
      return {
        ...response.data,
        results: response?.data?.results?.map((result: { targetDrive: TargetDrive }) => {
          return { ...result, targetDriveInfo: result.targetDrive };
        }),
      };
    });
  }
};

/**
 * Creates the drive if it does not already exist.
 *
 * `appId`, `driveSlug` and `driveTypeSlug` are the drive's address: every drive is owned by an app
 * and addressable as `/apps/{appSlug}/drives/{driveSlug}`. The server requires both slugs on create
 * and never derives or coerces one, so whatever is sent here has to be a valid slug already.
 *
 * `driveSlug` may be passed as `undefined`, and only for a *runtime instance* drive -- one per feed
 * channel, community or profile, named by the user. The slug is then derived here from `name` (or
 * the alias when the name yields nothing) and made unique among the slugs the owning app's existing
 * drives hold, since drive slugs are unique per owning app. That list is the one fetched below to
 * check whether the drive exists, so it costs no extra call.
 *
 * A slug is immutable once written and is an address other identities resolve against, so whatever
 * is sent here is permanent.
 *
 * `attributes` are stored on the drive when it is created (e.g. `IsCollaborativeChannel`). Like the
 * other settings, they are not applied to a drive that already exists.
 *
 * `zeroKnowledge`: the drive is created Private or Selective Share (odin-core
 * docs/zero-knowledge-drive-api-plan.md, step 4), with keys made here and locked with the zero-knowledge master
 * key, which is asked for only when the drive is new. The server never sees the drive key. A drive that exists
 * keeps its model.
 */
export const ensureDrive = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  name: string,
  metadata: string | undefined,
  allowAnonymousReads: boolean,
  allowSubscriptions: boolean,
  allowCdn: boolean,
  appId: string,
  driveSlug: string | undefined,
  driveTypeSlug: string,
  attributes?: { [key: string]: string },
  zeroKnowledge?: {
    sharingModel: ZeroKnowledgeSharingModel;
    getZkMasterKey: () => Promise<Uint8Array>;
  }
): Promise<boolean> => {
  const request = await getCreateDriveRequest(
    dotYouClient,
    targetDrive,
    name,
    metadata,
    allowAnonymousReads,
    allowSubscriptions,
    allowCdn,
    appId,
    driveSlug,
    driveTypeSlug,
    attributes,
    zeroKnowledge
  );
  return !request || (await createDrive(dotYouClient, request));
};

/** Creates the drive `request` describes (see `getCreateDriveRequest`). */
export const createDrive = (dotYouClient: DotYouClient, request: CreateDriveRequest) =>
  dotYouClient
    .createAxiosClient()
    .post('/drive-management/create', request)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:createDrive]', error);
      throw error;
    });

/** What creating a drive sends: the drive as its owning app defines it (see `ensureDrive`). */
export interface CreateDriveRequest {
  name: string;
  targetDrive: TargetDrive;
  metadata: string | undefined;
  allowAnonymousReads: boolean;
  allowSubscriptions: boolean;
  allowCdn: boolean;
  appId: string;
  driveSlug: string;
  driveTypeSlug: string;
  attributes?: { [key: string]: string };
  sharingModel?: ZeroKnowledgeSharingModel;
  zkKeys?: ZkConvertDriveRequest;
}

/**
 * The request that creates the drive, as `ensureDrive` sends it, or `undefined` when the drive exists: for a caller that
 * sends it with something else, as an app's install sends its drives with its registration.
 */
export const getCreateDriveRequest = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  name: string,
  metadata: string | undefined,
  allowAnonymousReads: boolean,
  allowSubscriptions: boolean,
  allowCdn: boolean,
  appId: string,
  driveSlug: string | undefined,
  driveTypeSlug: string,
  attributes?: { [key: string]: string },
  zeroKnowledge?: {
    sharingModel: ZeroKnowledgeSharingModel;
    getZkMasterKey: () => Promise<Uint8Array>;
  }
): Promise<CreateDriveRequest | undefined> => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('name', name);
  assertIfDefined('appId', appId);
  assertValidSlug('driveTypeSlug', driveTypeSlug);
  if (driveSlug !== undefined) assertValidSlug('driveSlug', driveSlug);

  const allDrives = await getDrives(dotYouClient, { pageNumber: 1, pageSize: 1000 });

  const foundDrive = allDrives.results.find((d) => drivesEqual(d.targetDriveInfo, targetDrive));

  if (foundDrive) return undefined;

  const slug =
    driveSlug ??
    deriveUniqueDriveSlug(
      name,
      targetDrive.alias,
      allDrives.results
        .filter((d) => stringGuidsEqual(d.appId ?? undefined, appId))
        .map((d) => d.driveSlug)
    );

  return {
    name: name,
    targetDrive: targetDrive,
    metadata: metadata,
    allowAnonymousReads: allowAnonymousReads,
    allowSubscriptions: allowSubscriptions,
    allowCdn: allowCdn,
    appId: appId,
    driveSlug: slug,
    driveTypeSlug: driveTypeSlug,
    attributes: attributes,
    ...(zeroKnowledge
      ? {
          sharingModel: zeroKnowledge.sharingModel,
          zkKeys: (await makeZkDriveKeys(targetDrive.alias, await zeroKnowledge.getZkMasterKey()))
            .request,
        }
      : {}),
  };
};

/**
 * What an app's requested drive settings would change on a drive that already exists.
 *
 * Requested attributes are merged into the drive's own: attributes the drive already has are kept,
 * and a requested value wins over an existing one. `attributes` is the full merged set, because
 * `updateattributes` replaces the drive's attributes with whatever it is sent.
 *
 * Subscriptions are only ever turned on: a request that leaves `allowSubscriptions` out or false
 * says nothing about a drive that already allows them.
 *
 * Empty when nothing would change.
 */
export const getRequestedDriveChanges = (
  drive: Pick<DriveDefinition, 'allowSubscriptions' | 'attributes'>,
  requested: { allowSubscriptions?: boolean; attributes?: { [key: string]: string } } | undefined
): { allowSubscriptions?: true; attributes?: { [key: string]: string } } => {
  const changes: { allowSubscriptions?: true; attributes?: { [key: string]: string } } = {};
  if (requested?.allowSubscriptions && !drive.allowSubscriptions) changes.allowSubscriptions = true;

  const requestedAttributes = requested?.attributes || {};
  if (Object.entries(requestedAttributes).some(([key, value]) => drive.attributes?.[key] !== value))
    changes.attributes = { ...drive.attributes, ...requestedAttributes };

  return changes;
};

export const editDriveMetadata = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newMetadata: string
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newMetadata', newMetadata);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    metadata: newMetadata,
  };

  return client
    .post('/drive-management/update-metadata', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveMetadata]', error);
      throw error;
    });
};

export const editDriveAllowAnonymousRead = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newAllowAnonymousRead: boolean
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newAllowAnonymousRead', newAllowAnonymousRead);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    allowAnonymousReads: newAllowAnonymousRead,
  };

  return client
    .post('/drive-management/set-drive-read-mode', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveAllowAnonymousRead]', error);
      throw error;
    });
};

export const editDriveArchiveFlag = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newArchived: boolean
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newArchived', newArchived);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    archived: newArchived,
  };

  return client
    .post('/drive-management/set-archive-drive', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveArchiveFlag]', error);
      throw error;
    });
};

/** POSTs `{ targetDrive }` to an owner endpoint that answers 202 Accepted and finishes in the background. */
const postAccepted = async (
  dotYouClient: DotYouClient,
  path: string,
  targetDrive: TargetDrive,
  tag: string
): Promise<boolean> => {
  assertIfDefined('targetDrive', targetDrive);

  const client = dotYouClient.createAxiosClient();
  return client
    .post(path, { targetDrive: targetDrive })
    .then((response) => response.status === 202)
    .catch((error) => {
      console.error(`[odin-js:${tag}]`, error);
      throw error;
    });
};

/**
 * Owner only. Hard-deletes every file on an archived, non-system drive and keeps the drive. Peers keep any copies
 * they received. Accepted (202), not done: the server removes the files in the background.
 */
export const emptyDrive = (dotYouClient: DotYouClient, targetDrive: TargetDrive) =>
  postAccepted(dotYouClient, '/drive-management/empty', targetDrive, 'emptyDrive');

/**
 * Owner only. Deletes an archived, non-system drive with all its files, its followers and every grant naming
 * it. Peers keep any copies they received. Accepted (202): the drive is gone at once, its files go in the
 * background, and its alias cannot be reused until they have.
 */
export const deleteDrive = (dotYouClient: DotYouClient, targetDrive: TargetDrive) =>
  postAccepted(dotYouClient, '/drive-management/delete', targetDrive, 'deleteDrive');

/** A drive still being emptied or deleted in the background. */
export interface DrivePurgeStatus {
  targetDrive: TargetDrive;
  name?: string;
  /** The app that owned the drive. */
  appId?: string;
  kind: 'empty' | 'delete';
  /** When the owner asked, unix ms. */
  requested: number;
  filesRemaining: number;
  lastError?: string;
  lastErrorAt?: number;
  /** No job is working on it any more; retryDrivePurge restarts it. */
  stopped: boolean;
  /**
   * Where the purge is. `finishing` means no files are left but a deleted drive's last cleanup has not run yet; its
   * alias stays taken until it has. Absent from servers older than the field.
   */
  phase?: DrivePurgePhase;
  /** When the job runs next, unix ms; after a failure, the retry. Absent once stopped. */
  nextRunAt?: number;
}

export type DrivePurgePhase = 'removingFiles' | 'finishing' | 'retrying' | 'stopped';

/** Owner only. Every empty and delete still being purged; empty when nothing is pending. */
export const getDrivePurges = async (dotYouClient: DotYouClient): Promise<DrivePurgeStatus[]> => {
  const client = dotYouClient.createAxiosClient();
  return client
    .get<DrivePurgeStatus[]>('/drive-management/purges')
    .then((response) => response.data)
    .catch((error) => {
      console.error('[odin-js:getDrivePurges]', error);
      throw error;
    });
};

/** Owner only. Restarts an empty or delete whose background job stopped. */
export const retryDrivePurge = (dotYouClient: DotYouClient, targetDrive: TargetDrive) =>
  postAccepted(dotYouClient, '/drive-management/purges/retry', targetDrive, 'retryDrivePurge');

export const editDriveAllowSubscriptions = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newAllowSubscriptions: boolean
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newAllowSubscriptions', newAllowSubscriptions);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    allowSubscriptions: newAllowSubscriptions,
  };

  return client
    .post('/drive-management/set-allow-subscriptions', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveAllowSubscriptions]', error);
      throw error;
    });
};

export const editDriveAllowCdn = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newAllowCdn: boolean
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newAllowCdn', newAllowCdn);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    allowCdn: newAllowCdn,
  };

  return client
    .post('/drive-management/set-allow-cdn', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveAllowCdn]', error);
      throw error;
    });
};

/**
 * Owner only. When on, only the owner, the owner's apps and the server may list the drive's files; anyone else reaches
 * a file only by an address they were given. The server refuses it on a system drive (403), and together with
 * allowSubscriptions (400, cannotAllowSubscriptionsOnDriveThatBlocksEnumeration).
 */
export const editDriveBlockEnumeration = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newBlockEnumeration: boolean
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newBlockEnumeration', newBlockEnumeration);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    blockEnumeration: newBlockEnumeration,
  };

  return client
    .post('/drive-management/set-block-enumeration', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveBlockEnumeration]', error);
      throw error;
    });
};

/**
 * Hands a drive that belongs to no app to one that does, and gives it the slug it answers to
 * under that app.
 *
 * One way, and owner-only. The server refuses a drive that already names an app, and refuses a
 * provisioned one outright. Both slugs are required: the server derives nothing and keeps nothing,
 * and a malformed or already-taken slug is rejected rather than turned into an address nobody asked
 * for.
 */
export const setDriveOwningApp = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  appId: string,
  driveSlug: string,
  driveTypeSlug: string
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('appId', appId);
  assertValidSlug('driveSlug', driveSlug);
  assertValidSlug('driveTypeSlug', driveTypeSlug);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    appId: appId,
    driveSlug: driveSlug,
    driveTypeSlug: driveTypeSlug,
  };

  return client
    .post('/drive-management/set-owner', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:setDriveOwningApp]', error);
      throw error;
    });
};

/**
 * Moves a drive from the app that owns it to another, at a new address.
 *
 * Requires the master key, so the owner console only. The old address stops resolving -- there is
 * no forwarding and no alias -- which is why both slugs are required here rather than derived.
 */
export const reassignDriveOwningApp = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  appId: string,
  driveSlug: string,
  driveTypeSlug: string
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('appId', appId);
  assertValidSlug('driveSlug', driveSlug);
  assertValidSlug('driveTypeSlug', driveTypeSlug);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    appId: appId,
    driveSlug: driveSlug,
    driveTypeSlug: driveTypeSlug,
  };

  return client
    .post('/drive-management/reassign-owner', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:reassignDriveOwningApp]', error);
      throw error;
    });
};

export const editDriveAttributes = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  newAttributes: { [key: string]: string }
) => {
  assertIfDefined('targetDrive', targetDrive);
  assertIfDefined('newAttributes', newAttributes);

  const client = dotYouClient.createAxiosClient();
  const data = {
    targetDrive: targetDrive,
    attributes: newAttributes,
  };

  return client
    .post('/drive-management/update-attributes', data)
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error('[odin-js:editDriveAttributes]', error);
      throw error;
    });
};

export interface DriveStatus {
  inbox: {
    oldestItemTimestamp: number;
    poppedCount: number;
    totalItems: number;
  };
  outbox: {
    checkedOutCount: number;
    nextItemRun: number;
    totalItems: number;
  };
  sizeInfo: {
    fileCount: number;
    size: number;
  };
}

/// Owner only, on V2 as on V1; the drive is addressed by its id, which is the V1 alias
export const getDriveStatus = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive
): Promise<DriveStatus> => {
  assertIfDefined('targetDrive', targetDrive);

  const client = dotYouClient.createAxiosClient();

  return client
    .get<DriveStatus>(`/drives/${targetDrive.alias}/status`)
    .then((response) => response.data)
    .catch((error) => {
      console.error('[odin-js:getDriveStatus]', error);
      throw error;
    });
};

/** @deprecated getDriveStatus calls V2 now */
export const getDriveStatusV2 = getDriveStatus;
