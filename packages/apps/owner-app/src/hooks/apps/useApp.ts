import { useRef, useState } from 'react';
import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateDriveRemoval } from '../drives/useDrive';
import {
  DotYouClient,
  editDriveAllowSubscriptions,
  editDriveBlockEnumeration,
  editDriveAttributes,
  CreateDriveRequest,
  createDrive,
  getCreateDriveRequest,
  getDrives,
  getRequestedDriveChanges,
  isZeroKnowledgeSharingModel,
  PermissionSet,
} from '@homebase-id/js-lib/core';
import { drivesEqual, stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { BlogConfig } from '@homebase-id/js-lib/public';
import { AppPermissionType, DriveGrant } from '@homebase-id/js-lib/network';
import { getWellKnownDriveOwningAppId } from '../../provider/app/wellKnownDrives';
import {
  AllowApp,
  GetAppRegistration,
  RegisterApp,
  UninstallApp,
  RevokeApp,
  UpdateAuthorizedCircles,
  UpdatePermissions,
} from '../../provider/app/AppManagementProvider';
import {
  AppRegistrationRequest,
  DriveGrantRequest,
  PermissionSetGrantRequest,
  PermissionUpdateRequest,
} from '../../provider/app/AppManagementProviderTypes';
import { invalidateApps } from './useApps';
import {
  ActionButtonState,
  invalidateCircles,
  t,
  useDotYouClientContext,
} from '@homebase-id/common-app';
import {
  backfillAppKeys,
  ensureIdentitySigningKey,
  getZkMasterKey,
  openZkMasterKeyWithPassword,
} from '../../provider/auth/ZeroKnowledgeProvider';

interface PermissionExtensionRequest extends Omit<PermissionUpdateRequest, 'drives'> {
  drives?: (DriveGrantRequest | DriveGrant)[];
}

/**
 * The password field of a page that may create private drives or give an app the permission to sign documents: shown
 * once a request needed the password (ZkPasswordNeededError), and kept, so a wrong password shows its error and the
 * owner types it again.
 */
export const useZkPasswordPrompt = () => {
  const [needed, setNeeded] = useState<ZkPasswordNeededError>();
  const needsPassword = !!needed;
  return {
    needsPassword,
    /** What the field says when the password is for the signing key; its own text is for private drives. */
    text: needed?.toSign ? needed.message : undefined,
    /** Call with a request's error: the one asking for the password shows the field. */
    onError: (error: unknown) => {
      if (error instanceof ZkPasswordNeededError) setNeeded(error);
    },
    /** For a dialog, whose page stays: closed, it asks for nothing the next time it opens. */
    reset: () => setNeeded(undefined),
    /** The error to show: not the one asking for the password, which the field answers. */
    shownError: (error: unknown) => (error instanceof ZkPasswordNeededError ? undefined : error),
    /** While the field is shown, a failed attempt leaves the button ready for the next. */
    buttonState: (state: ActionButtonState): ActionButtonState =>
      needsPassword && state === 'error' ? 'idle' : state,
  };
};

/**
 * A drive the app asked for Private or Private Share is new, or the app is given the permission to sign documents
 * (`toSign`), and this session holds no zero-knowledge master key: the page asks for the password and tries again
 * with it.
 */
export class ZkPasswordNeededError extends Error {
  constructor(readonly toSign = false) {
    super(
      toSign
        ? t('Enter your password to let this app sign documents as you')
        : t('Enter your password to create the zero-knowledge drives this app asked for')
    );
  }
}

/** The zero-knowledge master key, from this session or opened with `password`; without either the page asks for it. */
const zkMasterKeyOrAsk = async (dotYouClient: DotYouClient, password: string | undefined, toSign?: boolean) => {
  const key = await getZkMasterKey(dotYouClient);
  if (key) return key;
  if (!password) throw new ZkPasswordNeededError(toSign);
  return await openZkMasterKeyWithPassword(dotYouClient, password);
};

/**
 * The create requests for the drives an app asked for that do not exist yet, stamped with that app as their owner.
 *
 * Two questions decide whether a requested drive is created, and both have to be yes:
 *
 * 1. **Did the app ask for it to be created?** A grant carrying `driveMeta` with a `name` is the app
 *    describing a drive it wants; a grant without one is asking for access to a drive it expects to
 *    already be there. That is the condition this has always used.
 * 2. **Does the app own it?** A well-known drive belongs to a named app (see `wellKnownDrives`), and
 *    apps routinely request each other's: chat, mail, feed and community all ask for the profile and
 *    contacts drives, and community asks for the chat drive. Creating one of those from here would
 *    record the *requesting* app as its owner, which is wrong and permanent -- a drive's owning app
 *    is what its slug is unique within. So a well-known drive is only ever created by its own app;
 *    for anyone else it is somebody else's drive, and if it is absent the grant is the server's to
 *    refuse rather than ours to paper over. A drive not in that list is one the app invented, and an
 *    app owns what it invents.
 *
 * A drive type slug is required on any drive we do create: the app asking for a drive knows what
 * kind of drive it is, and guessing produces a permanent address nobody chose -- so this throws
 * rather than falling back to "it has the channel type, so call it a channel".
 *
 * The *drive* slug may still be undefined, and only for a runtime instance drive -- one per feed
 * channel or community, created through the extend-permissions flow. There `getCreateDriveRequest` derives it
 * from the name, unique against the slugs the owning app's drives already hold; the server requires
 * a stated slug and derives nothing. Every other drive names its own.
 *
 * A drive asked for Private or Private Share (`sharingModel`) is created zero knowledge, never created and then
 * converted (odin-core docs/zero-knowledge-drive-api-plan.md, step 4): its keys are made here, locked with the
 * zero-knowledge master key, from this session or opened with `password`. Without either it throws
 * ZkPasswordNeededError. Returns that key with the requests when a zero-knowledge drive is among them, so the app's
 * copy of its key can be locked once the app is granted it.
 */
const appOwnedDriveRequests = async (
  dotYouClient: DotYouClient,
  appId: string,
  drives?: (DriveGrantRequest | DriveGrant)[] | null,
  password?: string
): Promise<{ requests: CreateDriveRequest[]; zkMasterKey?: Uint8Array }> => {
  if (!drives) return { requests: [] };

  // Asked for only when a zero-knowledge drive is to be created, and once for all of them
  let zkMasterKey: Promise<Uint8Array> | undefined;
  const getMasterKey = () => (zkMasterKey ??= zkMasterKeyOrAsk(dotYouClient, password));

  const requests = await Promise.all(
    drives.map(async (driveGrant) => {
      // A DriveGrant already describes a drive that exists, so it carries no driveMeta and falls
      // straight through here.
      const driveMeta = (driveGrant as DriveGrantRequest).driveMeta;
      if (!driveMeta?.name) return;

      const drive = driveGrant.permissionedDrive.drive;
      const wellKnownOwner = getWellKnownDriveOwningAppId(drive);
      if (wellKnownOwner && !stringGuidsEqual(wellKnownOwner, appId)) return;

      if (!driveMeta.driveTypeSlug)
        throw new Error(
          `Drive "${driveMeta.name}" (${drive.alias}/${drive.type}) is missing its drive type ` +
            `slug (ts); a drive cannot be created without one.`
        );

      const request = await getCreateDriveRequest(
        dotYouClient,
        drive,
        driveMeta.name,
        driveMeta.description,
        driveMeta.allowAnonymousReads || false,
        driveMeta.allowSubscriptions || false,
        // Channel drives are always CDN-enabled
        stringGuidsEqual(drive.type, BlogConfig.DriveType),
        appId,
        driveMeta.driveSlug,
        driveMeta.driveTypeSlug,
        driveMeta.attributes,
        isZeroKnowledgeSharingModel(driveMeta.sharingModel)
          ? { sharingModel: driveMeta.sharingModel, getZkMasterKey: getMasterKey }
          : undefined
      );
      const withSettings: CreateDriveRequest | undefined = request && {
        ...request,
        blockEnumeration: driveMeta.blockEnumeration,
        ownerOnly: driveMeta.ownerOnly,
      };
      return withSettings;
    })
  );

  return {
    requests: requests.filter((request): request is CreateDriveRequest => !!request),
    zkMasterKey: zkMasterKey && (await zkMasterKey),
  };
};

export const maySignDocuments = (permissionSet?: PermissionSet | null) =>
  !!permissionSet?.keys?.includes(AppPermissionType.SignDocuments);

/** Whether saving `permissionSet` gives the permission to sign documents to an app that does not hold it. */
const givesSigningTo = async (dotYouClient: DotYouClient, appId: string, permissionSet?: PermissionSet | null) =>
  maySignDocuments(permissionSet) &&
  !maySignDocuments((await GetAppRegistration(dotYouClient, { appId }))?.grant.permissionSet);

/**
 * Before an app is given the permission to sign documents: the zero-knowledge master key its copy of the signing key
 * is locked with once the permission is saved, `opened` by a drive's request, the session's, or opened with
 * `password`; without any it throws ZkPasswordNeededError and nothing is saved. The identity's signing key is made
 * here when it has none, as the server refuses the permission without one.
 */
const prepareSigning = async (dotYouClient: DotYouClient, opened: Uint8Array | undefined, password?: string) => {
  const zkMasterKey = opened ?? (await zkMasterKeyOrAsk(dotYouClient, password, true));
  await ensureIdentitySigningKey(dotYouClient, zkMasterKey);
  return zkMasterKey;
};

/**
 * The app's copy of each zero-knowledge drive it is granted and lacks one of: a drive just created for it, and one
 * that already existed, such as Filesync's drive when Chat is granted it. Done with the key this page opened, or the
 * session's; without either, the app's next sign-in or the owner's next login fills it in. Its copy of the signing
 * key too, when it was just given the permission to sign (prepareSigning): after the permission is saved, as the
 * server takes that copy only for an app that holds it. A copy that could not be saved is left to the next login.
 */
const lockGrantedDrivesForApp = async (
  dotYouClient: DotYouClient,
  appId: string,
  openedZkMasterKey?: Uint8Array
) => {
  const zkMasterKey = openedZkMasterKey ?? (await getZkMasterKey(dotYouClient));
  if (!zkMasterKey) return;
  await backfillAppKeys(dotYouClient, zkMasterKey, appId).catch((error) =>
    console.warn(
      "The app's copies of its keys could not be saved; the next login does",
      error
    )
  );
};

/**
 * Applies what each grant asks for to its drive when the drive already exists: turns on
 * subscriptions or block listing and merges in the requested attributes (see `getRequestedDriveChanges`). A drive
 * just created from the app's request already has them, so it is left alone.
 *
 * `ownedByAppId` limits this to the drives that app owns. Install passes it, because there the owner
 * approves an app rather than drive settings; the pages where an app asks for drive settings show
 * each change and leave it out.
 */
export const applyRequestedDriveChanges = async (
  dotYouClient: DotYouClient,
  drives: (DriveGrantRequest | DriveGrant)[],
  ownedByAppId?: string
) => {
  const existingDrives = (await getDrives(dotYouClient, { pageNumber: 1, pageSize: 1000 })).results;

  await Promise.all(
    drives.map(async (driveGrant) => {
      const targetDrive = driveGrant.permissionedDrive.drive;
      const drive = existingDrives.find((d) => drivesEqual(d.targetDriveInfo, targetDrive));
      if (!drive) return;
      if (ownedByAppId && !stringGuidsEqual(drive.appId ?? undefined, ownedByAppId)) return;

      const changes = getRequestedDriveChanges(drive, (driveGrant as DriveGrantRequest).driveMeta);
      if (changes.attributes)
        await editDriveAttributes(dotYouClient, targetDrive, changes.attributes);
      if (changes.allowSubscriptions)
        await editDriveAllowSubscriptions(dotYouClient, targetDrive, true);
      if (changes.blockEnumeration) await editDriveBlockEnumeration(dotYouClient, targetDrive, true);
    })
  );
};

/** One call: the server makes the drives inside the registration's transaction, so a refused install leaves none. */
export const installApp = async (
  dotYouClient: DotYouClient,
  appRegRequest: AppRegistrationRequest,
  password?: string
) => {
  const { requests: ownDrives, zkMasterKey: drivesKey } = await appOwnedDriveRequests(
    dotYouClient,
    appRegRequest.appId,
    appRegRequest.drives,
    password
  );
  const zkMasterKey = maySignDocuments(appRegRequest.permissionSet)
    ? await prepareSigning(dotYouClient, drivesKey, password)
    : drivesKey;

  await RegisterApp(dotYouClient, { ...appRegRequest, drives: appRegRequest.drives ?? [], ownDrives });
  await lockGrantedDrivesForApp(dotYouClient, appRegRequest.appId, zkMasterKey);

  if (appRegRequest.drives)
    await applyRequestedDriveChanges(dotYouClient, appRegRequest.drives, appRegRequest.appId);
};

/** What an app asked for on top of what it holds: its new drives are created before it is granted them. */
export const extendAppPermissions = async (
  dotYouClient: DotYouClient,
  { appId, permissionSet, drives }: PermissionExtensionRequest,
  password?: string
) => {
  const { requests, zkMasterKey: drivesKey } = await appOwnedDriveRequests(dotYouClient, appId, drives, password);
  const zkMasterKey = (await givesSigningTo(dotYouClient, appId, permissionSet))
    ? await prepareSigning(dotYouClient, drivesKey, password)
    : drivesKey;
  await Promise.all(requests.map((request) => createDrive(dotYouClient, request)));

  const updated = await UpdatePermissions(dotYouClient, {
    appId,
    permissionSet,
    drives: drives || [],
  });
  await lockGrantedDrivesForApp(dotYouClient, appId, zkMasterKey);
  return updated;
};

/**
 * `lockGrantedDrives: false` leaves the app's copies of its private drives' keys to the caller: a page that updates
 * several apps locks them once afterwards (backfillAppKeys), rather than reading every app's keys per app. An app
 * given the permission to sign documents gets its copy of the signing key here all the same.
 */
export const updateAppPermissions = async (
  dotYouClient: DotYouClient,
  { appId, permissionSet, drives, lockGrantedDrives = true }: PermissionUpdateRequest & { lockGrantedDrives?: boolean },
  password?: string
) => {
  const zkMasterKey = (await givesSigningTo(dotYouClient, appId, permissionSet))
    ? await prepareSigning(dotYouClient, undefined, password)
    : undefined;

  const updated = await UpdatePermissions(dotYouClient, {
    appId,
    permissionSet,
    drives,
  });
  // A zero-knowledge drive granted from the console's own editors: the app's copy of its key
  if (lockGrantedDrives || zkMasterKey) await lockGrantedDrivesForApp(dotYouClient, appId, zkMasterKey);
  return updated;
};

export const useApp = ({ appId }: { appId?: string }) => {
  const queryClient = useQueryClient();
  const dotYouClient = useDotYouClientContext();
  // The owner's password, when creating a zero-knowledge drive or giving the permission to sign documents needs it
  // (ZkPasswordNeededError). Read by the mutations rather than passed to them, so react-query's mutation cache never holds it.
  const zkPassword = useRef<string>(undefined);

  const fetch = async ({ appId }: { appId: string }) => {
    return (await GetAppRegistration(dotYouClient, { appId: appId })) || null;
  };

  const registerNewApp = async (appRegRequest: AppRegistrationRequest) =>
    await installApp(dotYouClient, appRegRequest, zkPassword.current);

  const revokeAppInternal = async ({ appId }: { appId: string }) => {
    return await RevokeApp(dotYouClient, { appId: appId });
  };

  const allowAppInternal = async ({ appId }: { appId: string }) => {
    return await AllowApp(dotYouClient, { appId: appId });
  };

  const uninstallAppInternal = async ({
    appId,
    deleteOwnedCirclesAndDrives,
  }: {
    appId: string;
    deleteOwnedCirclesAndDrives: boolean;
  }) => {
    return await UninstallApp(dotYouClient, { appId, deleteOwnedCirclesAndDrives });
  };

  const updateAuthorizedCircles = async ({
    appId,
    circleIds,
    circleMemberPermissionGrant,
  }: {
    appId: string;
    circleIds: string[];
    circleMemberPermissionGrant: PermissionSetGrantRequest;
  }) => {
    return await UpdateAuthorizedCircles(dotYouClient, {
      appId,
      authorizedCircles: circleIds,
      circleMemberPermissionGrant,
    });
  };

  const extendPermissions = async (request: PermissionExtensionRequest) =>
    await extendAppPermissions(dotYouClient, request, zkPassword.current);

  const applyDriveChanges = async (drives: DriveGrantRequest[]) =>
    await applyRequestedDriveChanges(dotYouClient, drives);

  const updatePermissions = async (request: PermissionUpdateRequest & { lockGrantedDrives?: boolean }) =>
    await updateAppPermissions(dotYouClient, request, zkPassword.current);

  return {
    setZkPassword: (password: string | undefined) => (zkPassword.current = password),
    fetch: useQuery({
      queryKey: ['app', appId],
      queryFn: () => fetch({ appId: appId as string }),
      refetchOnWindowFocus: false,
      enabled: !!appId,
    }),
    registerNewApp: useMutation({
      mutationFn: registerNewApp,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateApps(queryClient);
        // Declared circles were created with the app.
        if (param.circles?.length) invalidateCircles(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    revokeApp: useMutation({
      mutationFn: revokeAppInternal,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateApps(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    allowApp: useMutation({
      mutationFn: allowAppInternal,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateApps(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    // Its circles and drives may go with it, and other apps lose those circles from their grants.
    uninstallApp: useMutation({
      mutationFn: uninstallAppInternal,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateDriveRemoval(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    updateAuthorizedCircles: useMutation({
      mutationFn: updateAuthorizedCircles,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateApps(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    updatePermissions: useMutation({
      mutationFn: updatePermissions,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateApps(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    extendPermissions: useMutation({
      mutationFn: extendPermissions,
      onSuccess: (data, param) => {
        invalidateApp(queryClient, param.appId);
        invalidateApps(queryClient);
      },
      onError: (ex) => {
        console.error(ex);
      },
    }),
    applyDriveChanges: useMutation({
      mutationFn: applyDriveChanges,
      onSettled: () => queryClient.invalidateQueries({ queryKey: ['drives'] }),
    }),
  };
};

export const invalidateApp = (queryClient: QueryClient, appId: string) => {
  queryClient.invalidateQueries({ queryKey: ['app', appId] });
};
