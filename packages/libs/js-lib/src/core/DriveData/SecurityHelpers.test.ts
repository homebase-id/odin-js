import { beforeEach, expect, test, vi } from 'vitest';
import { base64ToUint8Array, uint8ArrayToBase64 } from '../../helpers/DataUtil';
import { sealKeyId, readSealKeyId, zkLock } from '../../auth/providers/ZeroKnowledgeKeys';
import { ApiType, BaseDotYouClient, DotYouClient } from '../DotYouClient';
import { transformKeyHeaders } from './File/DriveFileManager';
import { HomebaseFile } from './File/DriveFileTypes';
import {
  clearZkKeys,
  decryptKeyHeader,
  getZkDriveKey,
  isClientLocked,
  isClientLockedKeyHeader,
  isDeposit,
  lockZkDriveKeyHeader,
  openClientLockedKeyHeader,
  refreshZkDriveKeys,
  saveZkAppKey,
  setZkKeyStorage,
} from './SecurityHelpers';

// Fixed values for the two client-locked key headers (odin-core docs/zero-knowledge-drive-api-plan.md,
// step 2). The same values are in odin-core (tests/apps/Odin.Hosting.Tests.V2/ZeroKnowledge/
// ClientLockedKeyHeaderVectorTests.cs); change both or neither. odin-core made the sealed one, with a
// throwaway key, so it is checked by opening it.
const driveKey = 'AAECAwQFBgcICQoLDA0ODw==';
const iv = 'EBESExQVFhcYGRobHB0eHw==';
const aesKey = 'ICEiIyQlJicoKSorLC0uLw==';
const zkDriveEncryptedAesKey = 'xqE7N4ePW4JvT4FiocjYeQeFPxlO+hclYcV072RPhmMJbAd9FxFTFUuXv4ql/85L';
const writeOnlyPrivateKeyPkcs8 =
  'MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBDCZAel29rv0BgBwa7LGp4+tmSi5g4LlRzkW9/ZLQNgeVdrB44imUOGeaKmn1eiPZsShZANiAATKPHfd0ojszgjchR06XVN2p/iaosbJedgQGD86jcH39CM7EjWiXa6wVTW3cWGdDXwWQYx4NHDg8lIWULARJhvn02W1/eoTtDkhdpQrY6KmVbxpY/ehNZlDlhlh3MntF40=';
const writeOnlyPublicKeyJwk =
  '{"kty":"EC","crv":"P-384","x":"yjx33dKI7M4I3IUdOl1Tdqf4mqLGyXnYEBg_Oo3B9_QjOxI1ol2usFU1t3FhnQ18","y":"FkGMeDRw4PJSFlCwESYb59Nltf3qE7Q5IXaUK2OiplW8aWP3oTWZQ5YZYdzJ7ReN"}';
const sealedEncryptedAesKey =
  'ARRSmXQEgEhVDqJf8V4wR/vfRnjuBiMDCgpqQ0EvwP8Sbhg/htjK6DPN0tPu9kf4VKIvY0JpI7ekZehCr+RJr6buacGObBkW+4KXwPFn4aNzze/w+3mTcGuj+8oKsvICcbFc5rPogLwn6Oz/OQuWmSn3xtY70ljeN7b6eV3wkBqmS0sKbr1o/iBvA+hgSlg/4KiDGsTq2pxlrCRLPvr2Vxjk';

const opened = (keyHeader: { iv: Uint8Array; aesKey: Uint8Array }) => ({
  iv: uint8ArrayToBase64(keyHeader.iv),
  aesKey: uint8ArrayToBase64(keyHeader.aesKey),
});

test('a zkDrive key header opens with the drive key', async () => {
  const keyHeader = {
    encryptionVersion: 1,
    type: 'zkDrive',
    iv,
    encryptedAesKey: zkDriveEncryptedAesKey,
  };
  expect(
    opened(await openClientLockedKeyHeader(keyHeader, { driveKey: base64ToUint8Array(driveKey) }))
  ).toEqual({ iv, aesKey });
  await expect(openClientLockedKeyHeader(keyHeader, {})).rejects.toThrow();
});

test("a sealed key header opens with the drive's write-only private key", async () => {
  const keyHeader = {
    encryptionVersion: 1,
    type: 'sealed',
    iv,
    encryptedAesKey: sealedEncryptedAesKey,
  };
  expect(readSealKeyId(sealedEncryptedAesKey)).toBe(await sealKeyId(writeOnlyPublicKeyJwk));
  const keys = { writeOnlyPrivateKey: base64ToUint8Array(writeOnlyPrivateKeyPkcs8) };
  expect(opened(await openClientLockedKeyHeader(keyHeader, keys))).toEqual({ iv, aesKey });
  await expect(
    openClientLockedKeyHeader(keyHeader, { driveKey: base64ToUint8Array(driveKey) })
  ).rejects.toThrow();
});

test('client-locked: sealed and zkDrive, by name or number; aes is not', () => {
  for (const type of ['sealed', 12, 'zkDrive', 13])
    expect(isClientLockedKeyHeader({ type }), `type ${type}`).toBe(true);
  for (const type of ['aes', 11])
    expect(isClientLockedKeyHeader({ type }), `type ${type}`).toBe(false);

  const file = (type: string, isEncrypted = true) => ({
    fileMetadata: { isEncrypted },
    sharedSecretEncryptedKeyHeader: { type },
  });
  expect([isClientLocked(file('zkDrive')), isDeposit(file('zkDrive'))]).toEqual([true, false]);
  expect([isClientLocked(file('sealed')), isDeposit(file('sealed'))]).toEqual([true, true]);
  expect(isClientLocked(file('sealed', false))).toBe(false);
});

test('an aes key header is not opened here', async () => {
  await expect(
    openClientLockedKeyHeader({ type: 'aes', iv, encryptedAesKey: zkDriveEncryptedAesKey }, {})
  ).rejects.toThrow();
});

// odin-core SelectiveShareKeyVectorTests' AppZkK, 0x40..0x4f; the drive's keys are the vectors above
const appZkKey = 'QEFCQ0RFRkdISUpLTE1OTw==';
const zkDrive = {
  alias: '9ff813aff2d61e2f9b9db189e72d1a11',
  type: '66ea8355ae4155c39b5a719166b510e3',
};
const otherDrive = {
  alias: 'e8475dc46cb4b6651c2d0dbd0f3aad5f',
  type: '8f448716e34cedf9014145e043ca6612',
};

const stored = new Map<string, string>();
beforeEach(async () => {
  stored.clear();
  setZkKeyStorage({
    get: async (name) => stored.get(name),
    set: async (name, value) => void stored.set(name, value),
    remove: async (name) => void stored.delete(name),
  });
  await saveZkAppKey(base64ToUint8Array(appZkKey));
});

/** The app's grants as `GET /auth/context` returns them: a zero-knowledge drive and an ordinary one. */
const refreshWith = async (
  zkGrant: Record<string, unknown>,
  whileInFlight?: () => Promise<void>
) => {
  const dotYouClient = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({
    get: async (url: string) => {
      expect(url).toBe('/auth/context');
      await whileInFlight?.();
      return {
        data: {
          caller: {},
          permissionContext: {
            permissionGroups: [
              {
                driveGrants: [
                  { permissionedDrive: { drive: otherDrive, permission: 'read' } },
                  {
                    permissionedDrive: { drive: zkDrive, permission: 'read' },
                    isZeroKnowledge: true,
                    ...zkGrant,
                  },
                ],
              },
            ],
          },
        },
      };
    },
  } as unknown as ReturnType<DotYouClient['createAxiosClient']>);
  await refreshZkDriveKeys(dotYouClient);
};

const lockedGrant = async () => ({
  zkAppKeyEncryptedStorageKey: await zkLock(
    base64ToUint8Array(driveKey),
    base64ToUint8Array(appZkKey)
  ),
  zkStorageKeyEncryptedWriteOnlyPrivateKey: await zkLock(
    base64ToUint8Array(writeOnlyPrivateKeyPkcs8),
    base64ToUint8Array(driveKey)
  ),
});

test("a zero-knowledge drive's keys open with the app key, and open its key headers", async () => {
  await refreshWith(await lockedGrant());

  const keys = await getZkDriveKey(zkDrive);
  expect(uint8ArrayToBase64(keys?.driveKey as Uint8Array)).toBe(driveKey);
  expect(uint8ArrayToBase64(keys?.writeOnlyPrivateKey as Uint8Array)).toBe(
    writeOnlyPrivateKeyPkcs8
  );

  const zkDriveHeader = { type: 'zkDrive', iv, encryptedAesKey: zkDriveEncryptedAesKey };
  const sealedHeader = { type: 'sealed', iv, encryptedAesKey: sealedEncryptedAesKey };
  expect(opened(await openClientLockedKeyHeader(zkDriveHeader, keys!))).toEqual({ iv, aesKey });
  expect(opened(await openClientLockedKeyHeader(sealedHeader, keys!))).toEqual({ iv, aesKey });

  // The alias as a GUID with dashes is the same drive
  const dashed = zkDrive.alias.replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
  expect(await getZkDriveKey({ ...zkDrive, alias: dashed })).toEqual(keys);
});

test('an ordinary drive has no zero-knowledge keys: its files open as before', async () => {
  await refreshWith(await lockedGrant());

  expect(await getZkDriveKey(otherDrive)).toBeUndefined();
  expect(await getZkDriveKey({ ...zkDrive, type: otherDrive.type })).toBeUndefined();
});

test('with no app key (a token without zkAppKey) a zero-knowledge drive reads as locked, not a crash', async () => {
  stored.clear();
  await refreshWith(await lockedGrant());

  expect(await getZkDriveKey(zkDrive)).toBeNull();
  expect(await getZkDriveKey(otherDrive)).toBeUndefined();
});

test('a zero-knowledge drive the app has no copy for, or one locked with another app key, reads as locked', async () => {
  await refreshWith({});
  expect(await getZkDriveKey(zkDrive)).toBeNull();

  await refreshWith({
    zkAppKeyEncryptedStorageKey: await zkLock(
      base64ToUint8Array(driveKey),
      base64ToUint8Array(driveKey)
    ),
  });
  expect(await getZkDriveKey(zkDrive)).toBeNull();

  // The drive key opens but its write-only key doesn't: its zkDrive headers still open
  await refreshWith({
    ...(await lockedGrant()),
    zkStorageKeyEncryptedWriteOnlyPrivateKey: await zkLock(
      base64ToUint8Array(writeOnlyPrivateKeyPkcs8),
      base64ToUint8Array(appZkKey)
    ),
  });
  const keys = await getZkDriveKey(zkDrive);
  expect(uint8ArrayToBase64(keys?.driveKey as Uint8Array)).toBe(driveKey);
  expect(keys?.writeOnlyPrivateKey).toBeUndefined();
});

test('sign-out forgets every zero-knowledge key', async () => {
  await refreshWith(await lockedGrant());

  await clearZkKeys();
  expect(stored.size).toBe(0);
  expect(await getZkDriveKey(zkDrive)).toBeUndefined();
});

test('a sign-out during a refresh wins: the drives are not written back', async () => {
  await refreshWith(await lockedGrant(), clearZkKeys);

  expect(stored.size).toBe(0);
  expect(await getZkDriveKey(zkDrive)).toBeUndefined();
});

test('of two refreshes in flight, the later one wins', async () => {
  await refreshWith({}, async () => refreshWith(await lockedGrant()));

  expect(uint8ArrayToBase64((await getZkDriveKey(zkDrive))?.driveKey as Uint8Array)).toBe(driveKey);
});

test("a refresh with an owner client leaves the app's drives as they are", async () => {
  await refreshWith(await lockedGrant());
  const drives = stored.get('zk-drives');

  const owner = new BaseDotYouClient({ api: ApiType.Owner, hostIdentity: 'frodo.dotyou.cloud' });
  await refreshZkDriveKeys(owner as DotYouClient);
  expect(stored.get('zk-drives')).toBe(drives);
});

test('a file key locked with the drive key is the zkDrive vector, and opens again', async () => {
  const fileKey = { iv: base64ToUint8Array(iv), aesKey: base64ToUint8Array(aesKey) };
  const locked = await lockZkDriveKeyHeader(fileKey, base64ToUint8Array(driveKey));

  expect(locked.type).toBe(13);
  expect(uint8ArrayToBase64(locked.iv)).toBe(iv);
  expect(uint8ArrayToBase64(locked.encryptedAesKey)).toBe(zkDriveEncryptedAesKey);
  expect(
    opened(await openClientLockedKeyHeader(locked, { driveKey: base64ToUint8Array(driveKey) }))
  ).toEqual({ iv, aesKey });
});

test('a transform opens the sealed vector and locks its file key into the zkDrive vector', async () => {
  const sealedHeader = { type: 'sealed', iv, encryptedAesKey: sealedEncryptedAesKey };
  const fileKey = await openClientLockedKeyHeader(sealedHeader, {
    writeOnlyPrivateKey: base64ToUint8Array(writeOnlyPrivateKeyPkcs8),
  });
  const transformed = await lockZkDriveKeyHeader(fileKey, base64ToUint8Array(driveKey));
  expect(uint8ArrayToBase64(transformed.encryptedAesKey)).toBe(zkDriveEncryptedAesKey);
});

test("decryptKeyHeader opens a client-locked key header with the keys of the identity's own drive", async () => {
  await refreshWith(await lockedGrant());
  const dotYouClient = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
  const zkDriveHeader = {
    encryptionVersion: 1,
    type: 'zkDrive',
    iv: base64ToUint8Array(iv),
    encryptedAesKey: base64ToUint8Array(zkDriveEncryptedAesKey),
  };
  const sealedHeader = {
    ...zkDriveHeader,
    type: 'sealed',
    encryptedAesKey: base64ToUint8Array(sealedEncryptedAesKey),
  };

  for (const header of [zkDriveHeader, sealedHeader])
    expect(opened(await decryptKeyHeader(dotYouClient, header, zkDrive))).toEqual({ iv, aesKey });

  // Without the drive, or on a drive that isn't zero knowledge, it can't
  await expect(decryptKeyHeader(dotYouClient, zkDriveHeader)).rejects.toThrow();
  await expect(decryptKeyHeader(dotYouClient, zkDriveHeader, otherDrive)).rejects.toThrow();
});

test('transformKeyHeaders sends only deposits, locked with the drive key, and returns per-file results', async () => {
  await refreshWith(await lockedGrant());
  const deposit = (fileId: string, versionTag: string) =>
    ({
      fileId,
      fileMetadata: { isEncrypted: true, versionTag },
      sharedSecretEncryptedKeyHeader: {
        encryptionVersion: 1,
        type: 'sealed',
        iv,
        encryptedAesKey: sealedEncryptedAesKey,
      },
    }) as unknown as HomebaseFile;
  const notADeposit = {
    ...deposit('own-file', 'tag'),
    sharedSecretEncryptedKeyHeader: {
      type: 'zkDrive',
      iv,
      encryptedAesKey: zkDriveEncryptedAesKey,
    },
  } as unknown as HomebaseFile;
  // Sealed to another key: left out, not a failure of the others
  const unopenable = deposit('old-key', 'tag');
  unopenable.sharedSecretEncryptedKeyHeader = {
    ...unopenable.sharedSecretEncryptedKeyHeader,
    encryptedAesKey: base64ToUint8Array(zkDriveEncryptedAesKey),
  };

  const results = [
    { fileId: 'a', keyHeader: { type: 'zkDrive' }, errorCode: null },
    { fileId: 'b', keyHeader: null, errorCode: 'notSealed' },
    { fileId: 'c', keyHeader: null, errorCode: 'invalidKeyHeader' },
    { fileId: 'd', keyHeader: null, errorCode: 'versionTagMismatch' },
  ];
  const post = vi.fn().mockResolvedValue({ data: { results } });
  const dotYouClient = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({ post } as unknown as ReturnType<
    DotYouClient['createAxiosClient']
  >);

  expect(
    await transformKeyHeaders(dotYouClient, zkDrive, [
      deposit('a', 'tag-a'),
      notADeposit,
      unopenable,
      deposit('b', 'tag-b'),
      deposit('c', 'tag-c'),
      deposit('d', 'tag-d'),
    ])
  ).toEqual(results);

  expect(post).toHaveBeenCalledOnce();
  const [url, body] = post.mock.calls[0];
  expect(url).toBe(`/drives/${zkDrive.alias}/files/transform-key-headers`);
  expect(
    body.files.map((f: { fileId: string; versionTag: string }) => [f.fileId, f.versionTag])
  ).toEqual([
    ['a', 'tag-a'],
    ['b', 'tag-b'],
    ['c', 'tag-c'],
    ['d', 'tag-d'],
  ]);
  for (const file of body.files) {
    expect(file.keyHeader.type).toBe(13);
    expect(uint8ArrayToBase64(file.keyHeader.iv)).toBe(iv);
    expect(uint8ArrayToBase64(file.keyHeader.encryptedAesKey)).toBe(zkDriveEncryptedAesKey);
  }
});

test('transformKeyHeaders needs the write-only key', async () => {
  await refreshWith({});
  const dotYouClient = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
  await expect(transformKeyHeaders(dotYouClient, zkDrive, [])).rejects.toThrow();
});
