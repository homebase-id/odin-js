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
  RegisterApp: async () => sent.push('register'),
}));

vi.mock('../../provider/auth/ZeroKnowledgeProvider', () => ({
  getZkMasterKey: async () => masterKey,
  openZkMasterKeyWithPassword: async () => masterKey,
  backfillAppKeys: async (_client: DotYouClient, key: Uint8Array) =>
    sent.push(key === masterKey ? 'lock' : 'lock without the key'),
}));

const dotYouClient = {} as DotYouClient;
const refusedWith = (errorCode: string) => ({ response: { data: { errorCode } } });

const photos: AppRegistrationRequest = {
  appId: '704334ed-e383-476b-b82e-2b0d5bab36fd',
  name: 'Homebase Photos',
  appSlug: 'photobase',
  drives: [
    {
      permissionedDrive: {
        drive: {
          alias: 'e3e5d4ed462a4fc0835c2d3722820be8',
          type: '764a8e3a13b946e1b53f092679dc9953',
        },
        permission: [],
      },
      driveMeta: {
        name: 'Photos',
        description: '',
        driveSlug: 'photos',
        driveTypeSlug: 'photos',
        sharingModel: 'selectiveShare',
      },
    },
  ],
} as AppRegistrationRequest;

describe('installApp', () => {
  beforeEach(() => {
    sent.length = 0;
    driveRefusals = [];
  });

  it('creates the drives before it registers the app', async () => {
    await installApp(dotYouClient, photos);
    expect(sent).toEqual(['drive', 'register', 'lock']);
  });

  it('registers an uninstalled app before its drives, which the server refuses until then', async () => {
    driveRefusals = [refusedWith('owningAppUninstalled')];
    await installApp(dotYouClient, photos);
    expect(sent).toEqual(['drive refused', 'register', 'drive', 'lock']);
  });

  it('registers nothing when a drive is refused for any other reason', async () => {
    const refusal = refusedWith('driveStillBeingDeleted');
    driveRefusals = [refusal];
    await expect(installApp(dotYouClient, photos)).rejects.toBe(refusal);
    expect(sent).toEqual(['drive refused']);
  });
});
