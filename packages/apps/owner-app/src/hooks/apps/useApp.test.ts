import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import type { AppRegistrationRequest } from '../../provider/app/AppManagementProviderTypes';
import {
  ZkPasswordNeededError,
  applyRequestedDriveChanges,
  extendAppPermissions,
  installApp,
  updateAppPermissions,
} from './useApp';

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
  GetAppRegistration: async () => {
    sent.push('read app');
    return { grant: { permissionSet: { keys: heldKeys } } };
  },
  UpdatePermissions: async () => sent.push('update'),
}));

// The permissions the app holds, as the server has them
let heldKeys: number[] = [];

// No key in the session unless a test gives it one: the app's copy is locked only with the key the drive's request opened.
let sessionKey: Uint8Array | undefined;
const passwordsTried: string[] = [];
let wrongPassword: unknown;
let signingKeyRefusal: unknown;
vi.mock('../../provider/auth/ZeroKnowledgeProvider', () => ({
  getZkMasterKey: async () => sessionKey,
  openZkMasterKeyWithPassword: async (_client: DotYouClient, password: string) => {
    passwordsTried.push(password);
    if (wrongPassword) throw wrongPassword;
    return masterKey;
  },
  ensureIdentitySigningKey: async (_client: DotYouClient, key: Uint8Array) => {
    if (signingKeyRefusal) throw signingKeyRefusal;
    sent.push(key === masterKey ? 'signing key' : 'signing key with another key');
  },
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
  it("locks the keys of an app that asked for no drive after its registration, with the session's key", async () => {
    sessionKey = masterKey;
    await installApp(dotYouClient, { appId: 's' } as AppRegistrationRequest);
    expect(sent).toEqual(['register', 'lock']);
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

const SIGN_DOCUMENTS = 1010;
const signer = { appId: 's', permissionSet: { keys: [10, SIGN_DOCUMENTS] } };
const SAVES = ['signing key', 'register', 'update', 'drive created alone', 'lock'];
const saved = () => sent.filter((step) => SAVES.includes(step));

const resetSigning = () => {
  sent.length = 0;
  registerRefusals = [];
  driveIsThere = false;
  requestRefusal = undefined;
  sessionKey = undefined;
  heldKeys = [];
  passwordsTried.length = 0;
  wrongPassword = undefined;
  signingKeyRefusal = undefined;
};

describe.each([
  {
    how: 'at install',
    give: (password?: string) => installApp(dotYouClient, signer as AppRegistrationRequest, password),
    steps: ['signing key', 'register', 'lock'],
  },
  {
    how: 'from the app page',
    give: (password?: string) => updateAppPermissions(dotYouClient, { ...signer, drives: [] }, password),
    steps: ['read app', 'signing key', 'update', 'lock'],
  },
  {
    how: 'when the app asks for more',
    give: (password?: string) => extendAppPermissions(dotYouClient, signer, password),
    steps: ['read app', 'signing key', 'update', 'lock'],
  },
])('giving an app the permission to sign documents $how', ({ give, steps }) => {
  beforeEach(resetSigning);

  it("makes sure of the signing key, then saves the permission, then locks the app's copy, with the session's key", async () => {
    sessionKey = masterKey;
    await give();
    expect(sent).toEqual(steps);
    expect(passwordsTried).toEqual([]);
  });

  it('asks for the password when the session holds no key, and saves nothing', async () => {
    const asked = await give().catch((error) => error);
    expect(asked).toBeInstanceOf(ZkPasswordNeededError);
    expect(asked).toMatchObject({
      toSign: true,
      message: 'Enter your password to let this app sign documents as you',
    });
    expect(saved()).toEqual([]);
  });

  it('does the same with the key the password opens', async () => {
    await give('password');
    expect(sent).toEqual(steps);
    expect(passwordsTried).toEqual(['password']);
  });

  it('saves nothing when the password is wrong', async () => {
    wrongPassword = new Error('Wrong password');
    await expect(give('guess')).rejects.toBe(wrongPassword);
    expect(saved()).toEqual([]);
  });

  it('does not save the permission when the signing key could not be made', async () => {
    sessionKey = masterKey;
    signingKeyRefusal = new Error('500');
    await expect(give()).rejects.toBe(signingKeyRefusal);
    expect(saved()).toEqual([]);
  });
});

describe('a request that does not give the permission to sign documents', () => {
  beforeEach(resetSigning);
  const reader = { appId: 'r', permissionSet: { keys: [10] }, drives: [] };

  it('is saved from the app page as before, and asks for no password', async () => {
    await updateAppPermissions(dotYouClient, reader);
    expect(sent).toEqual(['update']);
  });

  it('is saved when the app asks for more as before, and asks for no password', async () => {
    await extendAppPermissions(dotYouClient, reader);
    expect(sent).toEqual(['update']);
  });

  it("still locks the app's copies of its drives' keys with the session's key", async () => {
    sessionKey = masterKey;
    await updateAppPermissions(dotYouClient, reader);
    expect(sent).toEqual(['update', 'lock']);
  });

  it("leaves the app's copies to a caller that locks them itself", async () => {
    sessionKey = masterKey;
    await updateAppPermissions(dotYouClient, { ...reader, lockGrantedDrives: false });
    expect(sent).toEqual(['update']);
  });
});

describe('an app that already holds the permission to sign documents', () => {
  beforeEach(() => {
    resetSigning();
    heldKeys = [SIGN_DOCUMENTS];
  });

  it('keeps it through a save from the app page, with no password asked and no signing key made', async () => {
    await updateAppPermissions(dotYouClient, { ...signer, drives: [] });
    expect(sent).toEqual(['read app', 'update']);
  });

  it('keeps it when it asks for more, with no password asked and no signing key made', async () => {
    await extendAppPermissions(dotYouClient, signer);
    expect(sent).toEqual(['read app', 'update']);
  });
});

describe('the permission to sign documents together with drives', () => {
  beforeEach(resetSigning);
  const signerWithPhotos = { ...signer, drives: photos.drives };
  const plainDrive = {
    permissionedDrive: { drive: { alias: 'f', type: 'g' } },
    driveMeta: { name: 'Notes', driveTypeSlug: 'notes' },
  };

  it('asks once, as for the private drive, and opens the key with the password once', async () => {
    const asked = await installApp(dotYouClient, signerWithPhotos as AppRegistrationRequest).catch((error) => error);
    expect(asked).toBeInstanceOf(ZkPasswordNeededError);
    expect(asked.toSign).toBe(false);
    expect(saved()).toEqual([]);

    await installApp(dotYouClient, signerWithPhotos as AppRegistrationRequest, 'password');
    expect(passwordsTried).toEqual(['password']);
    expect(saved()).toEqual(['signing key', 'register', 'lock']);
  });

  it('asks for the password before a drive the app asked for is created', async () => {
    const request = { ...signer, drives: [plainDrive] } as Parameters<typeof extendAppPermissions>[1];
    await expect(extendAppPermissions(dotYouClient, request)).rejects.toBeInstanceOf(ZkPasswordNeededError);
    expect(saved()).toEqual([]);

    await extendAppPermissions(dotYouClient, request, 'password');
    expect(sent.slice(-4)).toEqual(['signing key', 'drive created alone', 'update', 'lock']);
  });

  it('gives an app page caller that locks drive keys itself the copy of the signing key all the same', async () => {
    sessionKey = masterKey;
    await updateAppPermissions(dotYouClient, { ...signer, drives: [], lockGrantedDrives: false });
    expect(sent).toEqual(['read app', 'signing key', 'update', 'lock']);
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
