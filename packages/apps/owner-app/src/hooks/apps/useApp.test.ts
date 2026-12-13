import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import type { AppRegistrationRequest } from '../../provider/app/AppManagementProviderTypes';
import { installApp } from './useApp';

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

vi.mock('@homebase-id/js-lib/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/core')>()),
  getDrives: async () => ({ results: [] }),
  // As the real one: the key is opened before the request is made, and only for a drive that isn't there.
  getCreateDriveRequest: async (...args: unknown[]) => {
    if (requestRefusal) throw requestRefusal;
    if (driveIsThere) return undefined;
    const zeroKnowledge = args[11] as { getZkMasterKey: () => Promise<Uint8Array> };
    await zeroKnowledge.getZkMasterKey();
    return { name: args[2], targetDrive: args[1], zkKeys: {} };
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

// No key in the session: the app's copy is locked only with the key the drive's request opened.
vi.mock('../../provider/auth/ZeroKnowledgeProvider', () => ({
  getZkMasterKey: async () => undefined,
  openZkMasterKeyWithPassword: async () => masterKey,
  backfillAppKeys: async (_client: DotYouClient, key: Uint8Array) =>
    sent.push(key === masterKey ? 'lock' : 'lock with another key'),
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
  });

  it('sends the drives it owns with its registration, in one call', async () => {
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['register', 'lock']);
    expect(registered?.ownDrives?.map((drive) => drive.name)).toEqual(['Photos']);
  });

  it('sends no drive that is there already', async () => {
    driveIsThere = true;
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['register']);
    expect(registered?.ownDrives).toEqual([]);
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
