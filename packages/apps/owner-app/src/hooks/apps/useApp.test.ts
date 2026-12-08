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
// The server's answers to creating the drive, in order; none left means it is created.
let driveRefusals: unknown[] = [];
let registerRefusals: unknown[] = [];

vi.mock('@homebase-id/js-lib/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/core')>()),
  getDrives: async () => ({ results: [] }),
  // As the real one: the key is opened before the drive is sent.
  ensureDrive: async (...args: unknown[]) => {
    const zeroKnowledge = args[11] as { getZkMasterKey: () => Promise<Uint8Array> };
    await zeroKnowledge.getZkMasterKey();
    const refusal = driveRefusals.shift();
    sent.push(refusal ? 'drive refused' : 'drive');
    if (refusal) throw refusal;
    return true;
  },
}));

vi.mock('../../provider/app/AppManagementProvider', () => ({
  RegisterApp: async () => {
    const refusal = registerRefusals.shift();
    sent.push(refusal ? 'register refused' : 'register');
    if (refusal) throw refusal;
  },
}));

// No key in the session: the app's copy is locked only with the key the drive's creation opened.
vi.mock('../../provider/auth/ZeroKnowledgeProvider', () => ({
  getZkMasterKey: async () => undefined,
  openZkMasterKeyWithPassword: async () => masterKey,
  backfillAppKeys: async (_client: DotYouClient, key: Uint8Array) =>
    sent.push(key === masterKey ? 'lock' : 'lock with another key'),
}));

const dotYouClient = {} as DotYouClient;
const refusedWith = (errorCode: string) => ({ response: { data: { errorCode } } });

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
    driveRefusals = [];
    registerRefusals = [];
  });

  it('creates the drives before it registers the app', async () => {
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['drive', 'register', 'lock']);
  });

  it('registers an uninstalled app first, then creates its drives as its request describes them', async () => {
    driveRefusals = [refusedWith('owningAppUninstalled')];
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['drive refused', 'register', 'drive', 'lock']);
  });

  it('finishes on a second try when the first failed after registering the app', async () => {
    const offline = new Error('offline');
    driveRefusals = [refusedWith('owningAppUninstalled'), offline];
    await expect(installApp(dotYouClient, photos, 'password')).rejects.toBe(offline);
    expect(sent).toEqual(['drive refused', 'register', 'drive refused']);

    sent.length = 0;
    registerRefusals = [refusedWith('appAlreadyRegistered')];
    await installApp(dotYouClient, photos, 'password');
    expect(sent).toEqual(['drive', 'register refused', 'lock']);
  });

  it('stops when the registration is refused for any other reason', async () => {
    const refusal = refusedWith('driveStillBeingDeleted');
    driveRefusals = [refusedWith('owningAppUninstalled')];
    registerRefusals = [refusal];
    await expect(installApp(dotYouClient, photos, 'password')).rejects.toBe(refusal);
    expect(sent).toEqual(['drive refused', 'register refused']);
  });

  it('registers nothing when a drive is refused for any other reason', async () => {
    const refusal = refusedWith('driveStillBeingDeleted');
    driveRefusals = [refusal];
    await expect(installApp(dotYouClient, photos, 'password')).rejects.toBe(refusal);
    expect(sent).toEqual(['drive refused']);
  });
});
