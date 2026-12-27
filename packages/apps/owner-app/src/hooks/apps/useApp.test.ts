import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import type { AppRegistrationRequest } from '../../provider/app/AppManagementProviderTypes';
import { applyRequestedDriveChanges, installApp } from './useApp';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ t: (text: string) => text }));
vi.mock('../drives/useDrive', () => ({}));
vi.mock('./useApps', () => ({}));

const masterKey = new Uint8Array([1, 2, 3]);
const sent: string[] = [];
let registered: AppRegistrationRequest | undefined;
let registerRefusals: unknown[] = [];
// Whether the drive is there already, so there is nothing to create
let driveIsThere = false;
let requestRefusal: unknown;
let existingDrives: unknown[] = [];

vi.mock('@homebase-id/js-lib/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/core')>()),
  getDrives: async () => ({ results: existingDrives }),
  editDriveBlockEnumeration: async (_client: DotYouClient, _drive: unknown, on: boolean) =>
    sent.push(`block listing ${on}`),
  // As the real one: the key is opened before the request is made, and only for a drive that isn't there.
  getCreateDriveRequest: async (...args: unknown[]) => {
    if (requestRefusal) throw requestRefusal;
    if (driveIsThere) return undefined;
    const zeroKnowledge = args[11] as { getZkMasterKey: () => Promise<Uint8Array> } | undefined;
    await zeroKnowledge?.getZkMasterKey();
    return { name: args[2], targetDrive: args[1], allowAnonymousReads: args[4], ...(zeroKnowledge && { zkKeys: {} }) };
  },
  createDrive: async () => {
    sent.push('drive created alone');
    return true;
  },
}));

vi.mock('../../provider/app/AppManagementProvider', () => ({
  RegisterApp: async (_client: DotYouClient, request: AppRegistrationRequest) => {
    const refusal = registerRefusals.shift();
    sent.push(refusal ? 'register refused' : 'register');
    if (refusal) throw refusal;
    registered = request;
  },
}));

// No key in the session unless a test gives it one: the app's copy is locked only with the key the drive's request opened.
let sessionKey: Uint8Array | undefined;
vi.mock('../../provider/auth/ZeroKnowledgeProvider', () => ({
  getZkMasterKey: async () => sessionKey,
  openZkMasterKeyWithPassword: async () => masterKey,
  backfillAppKeys: async (_client: DotYouClient, key: Uint8Array, appId: string) =>
    sent.push(key === masterKey ? 'lock' : key === sessionKey ? `lock ${appId} with the session's key` : 'lock with another key'),
}));

const dotYouClient = {} as DotYouClient;

const photos = {
  appId: 'a',
  drives: [
    {
      permissionedDrive: { drive: { alias: 'b', type: 'c' } },
      driveMeta: { name: 'Photos', driveTypeSlug: 'photos', sharingModel: 'selectiveShare' },
    },
  ],
} as AppRegistrationRequest;

describe('installApp', () => {
  beforeEach(() => {
    sent.length = 0;
    registered = undefined;
    registerRefusals = [];
    driveIsThere = false;
    requestRefusal = undefined;
    sessionKey = undefined;
  });

  it('sends the drives it owns with its registration, in one call', async () => {
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['register', 'lock']);
    expect(registered?.ownDrives?.map((drive) => drive.name)).toEqual(['Photos']);
  });

  it("sends a drive's block listing and owner-only as the app asked", async () => {
    const webDrop = {
      appId: 'w',
      drives: [
        {
          permissionedDrive: { drive: { alias: 'd', type: 'e' } },
          driveMeta: { name: 'WebDrop', driveTypeSlug: 'webdrop', allowAnonymousReads: true, blockEnumeration: true, ownerOnly: false },
        },
      ],
    } as AppRegistrationRequest;
    await installApp(dotYouClient, webDrop, 'password');
    expect(registered?.ownDrives?.[0]).toMatchObject({ blockEnumeration: true, ownerOnly: false, allowAnonymousReads: true });
  });

  it('sends no drive that is there already', async () => {
    driveIsThere = true;
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['register']);
    expect(registered?.ownDrives).toEqual([]);
  });

  // The server takes a copy of the signing key only for an app that holds the permission, so it is saved first
  it("locks the keys of an app that asked for no drive, the signing key's copy among them, after its registration", async () => {
    sessionKey = new Uint8Array([4, 5, 6]);
    const signer = { appId: 's', permissionSet: { keys: [1010] } } as AppRegistrationRequest;
    await installApp(dotYouClient, signer);
    expect(sent).toEqual(['register', "lock s with the session's key"]);
    expect(registered?.permissionSet?.keys).toEqual([1010]);
  });

  it('leaves the keys to the next login when this session holds no zero-knowledge master key', async () => {
    const signer = { appId: 's', permissionSet: { keys: [1010] } } as AppRegistrationRequest;
    await installApp(dotYouClient, signer);
    expect(sent).toEqual(['register']);
  });

  it('registers nothing when its drives cannot be prepared', async () => {
    requestRefusal = new Error('no password for the private drive');
    await expect(installApp(dotYouClient, photos)).rejects.toBe(requestRefusal);
    expect(sent).toEqual([]);
  });

  it('creates nothing on its own when the registration is refused', async () => {
    const refusal = { response: { data: { errorCode: 'driveStillBeingDeleted' } } };
    registerRefusals = [refusal];
    await expect(installApp(dotYouClient, photos, 'password')).rejects.toBe(refusal);
    expect(sent).toEqual(['register refused']);
  });
});

describe('applyRequestedDriveChanges', () => {
  beforeEach(() => {
    sent.length = 0;
    existingDrives = [];
  });

  it('turns on block listing on a drive that lacks it, when the app asks', async () => {
    const target = { alias: 'd', type: 'e' };
    existingDrives = [{ targetDriveInfo: target, appId: 'w', blockEnumeration: false, allowSubscriptions: false }];
    const grant = { permissionedDrive: { drive: target }, driveMeta: { name: 'WebDrop', blockEnumeration: true } };
    await applyRequestedDriveChanges(dotYouClient, [grant] as never, 'w');
    expect(sent).toEqual(['block listing true']);
  });
});
