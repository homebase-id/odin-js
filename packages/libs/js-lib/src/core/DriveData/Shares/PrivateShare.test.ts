import { beforeEach, expect, test, vi } from 'vitest';
import { ApiType, DotYouClient } from '../../DotYouClient';
import { cbcDecrypt, cbcEncrypt } from '../../../helpers/AesEncrypt';
import {
  base64ToUint8Array,
  byteArrayToString,
  getRandom16ByteArray,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '../../../helpers/DataUtil';
import { zkLock } from '../../../auth/providers/ZeroKnowledgeKeys';
import {
  encryptWithKeyheader,
  lockZkDriveKeyHeader,
  openClientLockedKeyHeader,
  setZkKeyStorage,
} from '../SecurityHelpers';
import { EncryptedKeyHeader, KeyHeader, SecurityGroupType } from '../File/DriveFileTypes';
import { UploadFileMetadata } from '../Upload/DriveUploadTypes';
import { patchFile, uploadFile } from '../Upload/DriveFileUploader';
import { pureUpdateOverPeerV2, pureUploadV2 } from '../Upload/UploadHelpers';
import {
  getFileHeaderOverPeer,
  getPayloadBytesOverPeer,
} from '../../../peer/peerData/File/PeerFileProvider';
import { queryBatchOverPeer } from '../../../peer/peerData/Query/PeerDriveQueryService';
import { uploadFileOverPeer } from '../../../peer/peerData/Upload/PeerFileUploader';
import {
  getMemberCircleKey,
  getOwnCircleKey,
  sealCircleKeyToMembers,
  shareFiles,
  withdrawShare,
} from './ShareProvider';
import { openFileKey } from './ShareKeys';

vi.mock('../Upload/UploadHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../Upload/UploadHelpers')>()),
  pureUploadV2: vi.fn(),
  pureUpdateOverPeerV2: vi.fn(),
}));

// The owner's Private Share drive; the member's matching drive has the same alias
const drive = {
  alias: '9ff813aff2d61e2f9b9db189e72d1a11',
  type: '66ea8355ae4155c39b5a719166b510e3',
};
const owner = 'frodo.dotyou.cloud';
const member = 'sam.dotyou.cloud';
const circleId = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff';
const fileId = '5a3503d3-c99e-4392-bcf0-8dc0c71919e2';
const globalTransitId = '12345678-9abc-def0-1234-56789abcdef0';
const sharedSecret = new Uint8Array(16).fill(1);

// ClientLockedKeyHeaderVectorTests' key pair stands in for the member's drive's write-only key
const writeOnlyPrivateKey = base64ToUint8Array(
  'MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBDCZAel29rv0BgBwa7LGp4+tmSi5g4LlRzkW9/ZLQNgeVdrB44imUOGeaKmn1eiPZsShZANiAATKPHfd0ojszgjchR06XVN2p/iaosbJedgQGD86jcH39CM7EjWiXa6wVTW3cWGdDXwWQYx4NHDg8lIWULARJhvn02W1/eoTtDkhdpQrY6KmVbxpY/ehNZlDlhlh3MntF40='
);
const writeOnlyPublicKeyJwk =
  '{"kty":"EC","crv":"P-384","x":"yjx33dKI7M4I3IUdOl1Tdqf4mqLGyXnYEBg_Oo3B9_QjOxI1ol2usFU1t3FhnQ18","y":"FkGMeDRw4PJSFlCwESYb59Nltf3qE7Q5IXaUK2OiplW8aWP3oTWZQ5YZYdzJ7ReN"}';

const ownerDriveKey = getRandom16ByteArray();
const fileKey: KeyHeader = { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() };
const payloadIv = getRandom16ByteArray();
const payloadText = 'a payload long enough to span a few AES blocks of the shared file';

const client = (hostIdentity: string) =>
  new DotYouClient({ api: ApiType.App, hostIdentity, sharedSecret });

/** One device's key store: its app key and its grant of the drive, with the write-only key when given */
const signIn = async (driveKey: Uint8Array, writeOnly?: Uint8Array) => {
  const appKey = getRandom16ByteArray();
  const stored = new Map<string, string>([
    ['zk-app-key', uint8ArrayToBase64(appKey)],
    [
      'zk-drives',
      JSON.stringify([
        {
          permissionedDrive: { drive, permission: 'readWrite' },
          isZeroKnowledge: true,
          zkAppKeyEncryptedStorageKey: await zkLock(driveKey, appKey),
          zkStorageKeyEncryptedWriteOnlyPrivateKey:
            writeOnly && (await zkLock(writeOnly, driveKey)),
        },
      ]),
    ],
  ]);
  setZkKeyStorage({
    get: async (name) => stored.get(name),
    set: async (name, value) => void stored.set(name, value),
    remove: async (name) => void stored.delete(name),
  });
};

/** A fake identity server: answers by method and route, and keeps what was written */
const serve = (dotYouClient: DotYouClient, routes: Record<string, (body?: unknown) => unknown>) => {
  const call = (method: string) =>
    vi.fn(async (url: string, body?: unknown) => {
      const route = Object.keys(routes).find((key) => `${method} ${url}`.startsWith(key));
      if (!route) throw new Error(`No route for ${method} ${url}`);
      return route.includes('/payload/') ? routes[route](body) : { data: routes[route](body) };
    });
  const axios = { get: call('GET'), put: call('PUT'), post: call('POST'), delete: call('DELETE') };
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue(
    axios as unknown as ReturnType<DotYouClient['createAxiosClient']>
  );
  return axios;
};

/** The owner's file, as it is stored: content and payload under the file key, its key header locked with the drive key */
const storedFile = async () => ({
  fileId,
  fileState: 'active' as const,
  fileSystemType: 'Standard' as const,
  serverMetadata: undefined,
  fileMetadata: {
    globalTransitId,
    isEncrypted: true,
    versionTag: 'tag',
    appData: {
      fileType: 1,
      content: uint8ArrayToBase64(
        await encryptWithKeyheader(stringToUint8Array('{"note":"shared"}'), fileKey)
      ),
    },
    payloads: [{ key: 'pay_key', iv: uint8ArrayToBase64(payloadIv) }],
  } as never,
  sharedSecretEncryptedKeyHeader: await lockZkDriveKeyHeader(fileKey, ownerDriveKey),
});

/** What the server gets in a multipart upload: the instructions and the descriptor opened with the shared secret */
const sent = async (data: FormData) => {
  const instructions = JSON.parse(await (data.get('instructions') as File).text());
  const descriptor = JSON.parse(
    byteArrayToString(
      await cbcDecrypt(
        new Uint8Array(await (data.get('metadata') as File).arrayBuffer()),
        base64ToUint8Array(instructions.transferIv),
        sharedSecret
      )
    )
  );
  return { instructions, descriptor, data };
};

const metadata = (): UploadFileMetadata => ({
  allowDistribution: false,
  isEncrypted: true,
  accessControlList: { requiredSecurityGroup: SecurityGroupType.Connected },
  appData: { fileType: 1, content: '{"note":"edited"}' },
});

// The owner shares the file with the circle and seals the circle's key to the member; what the server then holds
const ownerShares = async () => {
  await signIn(ownerDriveKey);
  const frodo = client(owner);
  let circleKey: string | null = null;
  const written: Record<string, unknown> = {};
  serve(frodo, {
    [`GET /connections/circles/${circleId}/share-key/unsealed-members`]: () => [member],
    [`GET /connections/circles/${circleId}/share-key`]: () => ({ appKeyLockedShareKey: circleKey }),
    [`PUT /connections/circles/${circleId}/share-key/members`]: (body) => (written.members = body),
    [`PUT /connections/circles/${circleId}/share-key`]: (body) =>
      (circleKey = (body as { appKeyLockedShareKey: string }).appKeyLockedShareKey),
    [`GET /peer/${member}/apps/journal/drives/notes/public-key`]: () => ({
      publicKeyJwk: writeOnlyPublicKeyJwk,
      isZeroKnowledge: true,
      sharingModel: 'selectiveShare',
    }),
    [`PUT /drives/${drive.alias}/shares`]: (body) => (written.shares = body),
    [`DELETE /drives/${drive.alias}/files/${fileId}/shares/${circleId}`]: () =>
      (written.withdrawn = true),
  });

  await shareFiles(frodo, drive, [await storedFile()], circleId, 1 | 2);
  expect(await sealCircleKeyToMembers(frodo, circleId, 'journal', 'notes')).toEqual([member]);
  return {
    frodo,
    written: written as {
      shares: {
        shares: { fileId: string; circleId: string; permissions: number; lockedFileKey: string }[];
      };
      members: { sealedFrom: string; members: { odinId: string; sealedKey: string }[] };
      withdrawn?: boolean;
    },
    circleKey: (await getOwnCircleKey(frodo, circleId)).key,
  };
};

/** The member's device, reading from the owner through their own server, which passes the share's key header on */
const memberReads = async (shares: Awaited<ReturnType<typeof ownerShares>>['written']) => {
  await signIn(getRandom16ByteArray(), writeOnlyPrivateKey);
  const sam = client(member);
  const file = await storedFile();
  const header = {
    ...file,
    sharedSecretEncryptedKeyHeader: {
      encryptionVersion: 1,
      type: 'share',
      iv: uint8ArrayToBase64(fileKey.iv),
      encryptedAesKey: shares.shares.shares[0].lockedFileKey,
    },
    shares: [{ circleId, permissions: 'read, write', created: 1, modified: 1 }],
  };
  const payload = await cbcEncrypt(stringToUint8Array(payloadText), payloadIv, fileKey.aesKey);
  const fileRoute = `/peer/${owner}/drives/${drive.alias}/files/${fileId}`;
  const http = serve(sam, {
    [`GET /peer/${owner}/circles/${circleId}/share-key`]: () => ({
      sealedKey: shares.members.members[0]?.sealedKey ?? null,
    }),
    [`GET ${fileRoute}/header`]: () => structuredClone(header),
    [`GET ${fileRoute}/payload/pay_key`]: () => ({
      data: payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength),
      headers: { payloadencrypted: 'True', decryptedcontenttype: 'text/plain' },
    }),
    [`POST /peer/${owner}/drives/${drive.alias}/query-batch`]: () => ({
      searchResults: [structuredClone(header)],
    }),
  });
  return { sam, http };
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test("the owner shares a file with a circle: its file key locked with the circle's key, which is sealed to the member", async () => {
  const { written, circleKey } = await ownerShares();

  const [share] = written.shares.shares;
  expect(share).toMatchObject({ fileId, circleId, permissions: 3 });
  const opened = await openFileKey(
    circleKey,
    share.lockedFileKey,
    drive.alias,
    fileId,
    undefined,
    circleId
  );
  expect(uint8ArrayToBase64(opened)).toBe(uint8ArrayToBase64(fileKey.aesKey));
  expect(written.members.members.map((m) => m.odinId)).toEqual([member]);
});

test('a member opens the shared header, its payload and a query page with their copy of the circle key', async () => {
  const { written } = await ownerShares();
  const { sam, http } = await memberReads(written);

  const header = await getFileHeaderOverPeer<{ note: string }>(sam, owner, drive, fileId);
  expect(header?.fileMetadata.appData.content).toEqual({ note: 'shared' });

  const payload = await getPayloadBytesOverPeer(sam, owner, drive, fileId, 'pay_key');
  expect(byteArrayToString(payload!.bytes)).toBe(payloadText);

  const page = await queryBatchOverPeer(sam, owner, { targetDrive: drive }, undefined, {
    decrypt: true,
  });
  expect(page.searchResults[0].fileMetadata.appData.content).toBe('{"note":"shared"}');

  // The sealed copy is fetched once
  const fetched = http.get.mock.calls.filter(([url]) =>
    url.endsWith(`/circles/${circleId}/share-key`)
  );
  expect(fetched).toHaveLength(1);
});

test("a query page keeps a shared file whose circle key isn't sealed to the member yet, without content", async () => {
  const { written } = await ownerShares();
  const { sam } = await memberReads({ ...written, members: { ...written.members, members: [] } });

  const page = await queryBatchOverPeer(sam, owner, { targetDrive: drive }, undefined, {
    decrypt: true,
  });
  expect(page.searchResults).toHaveLength(1);
  expect(page.searchResults[0].fileMetadata.appData.content).toBeUndefined();
});

test('a member with Write edits the file through the share: the same file key, a new IV, no key sent', async () => {
  const { written } = await ownerShares();
  const { sam } = await memberReads(written);
  vi.mocked(pureUpdateOverPeerV2).mockResolvedValue({} as never);

  const header = (await getFileHeaderOverPeer(sam, owner, drive, fileId, { decrypt: false }))!;
  const { decryptKeyHeaderOverPeer } = await import('./ShareProvider');
  const keyHeader = await decryptKeyHeaderOverPeer(sam, owner, drive, header);
  await patchFile(
    sam,
    keyHeader,
    {
      file: { globalTransitId, targetDrive: drive },
      versionTag: 'tag',
      locale: 'peer',
      recipients: [owner],
    },
    metadata(),
    undefined,
    undefined,
    undefined,
    undefined,
    { throughShare: true }
  );

  const { descriptor } = await sent(vi.mocked(pureUpdateOverPeerV2).mock.calls[0][3]);
  expect(descriptor.encryptedKeyHeader).toMatchObject({ type: 14, encryptedAesKey: '' });
  const newIv = base64ToUint8Array(descriptor.encryptedKeyHeader.iv);
  expect(uint8ArrayToBase64(newIv)).not.toBe(uint8ArrayToBase64(fileKey.iv));
  // The caller's header still opens the file as it was
  expect(uint8ArrayToBase64(keyHeader.iv)).toBe(uint8ArrayToBase64(fileKey.iv));
  const content = await cbcDecrypt(
    base64ToUint8Array(descriptor.fileMetadata.appData.content),
    newIv,
    fileKey.aesKey
  );
  expect(byteArrayToString(content)).toBe('{"note":"edited"}');
});

test("a member's new file is sealed to the owner's drive and shared with their circle, bound to the id they pick", async () => {
  const { written, circleKey } = await ownerShares();
  const { sam, http } = await memberReads(written);
  http.post.mockResolvedValue({ data: { recipientStatus: {} } });

  await uploadFileOverPeer(
    sam,
    { transferIv: getRandom16ByteArray(), recipients: [owner], remoteTargetDrive: drive },
    metadata(),
    undefined,
    undefined,
    true,
    {
      sealTo: writeOnlyPublicKeyJwk,
      shareWith: [
        {
          circleId,
          circleKey: await getMemberCircleKey(sam, owner, circleId, drive),
          permissions: 1 | 2,
        },
      ],
    }
  );

  const { descriptor } = await sent(http.post.mock.calls[0][1] as FormData);
  expect(descriptor.encryptedKeyHeader.type).toBe(12);
  const sealed = await openClientLockedKeyHeader(descriptor.encryptedKeyHeader, {
    writeOnlyPrivateKey,
  });
  const [share] = descriptor.shares;
  expect(share.fileId).toBeUndefined();
  const opened = await openFileKey(
    circleKey,
    share.lockedFileKey,
    drive.alias,
    undefined,
    descriptor.globalTransitId,
    circleId
  );
  expect(uint8ArrayToBase64(opened)).toBe(uint8ArrayToBase64(sealed.aesKey));
});

test("a device without the drive's key deposits only when told to: sealed to the drive's write-only key", async () => {
  // A write-only grant: no copy of the drive's key
  setZkKeyStorage({
    get: async (name) =>
      name === 'zk-drives'
        ? JSON.stringify([
            { permissionedDrive: { drive, permission: 'write' }, isZeroKnowledge: true },
          ])
        : undefined,
    set: async () => undefined,
    remove: async () => undefined,
  });
  const writer = client(owner);
  vi.mocked(pureUploadV2).mockResolvedValue({ file: { fileId, targetDrive: drive } } as never);
  const upload = (sealTo?: string) =>
    uploadFile(
      writer,
      { transferIv: getRandom16ByteArray(), storageOptions: { drive } },
      metadata(),
      undefined,
      undefined,
      true,
      undefined,
      { sealTo }
    );

  await expect(upload()).rejects.toThrow(/no key for the zero-knowledge drive/);
  expect(pureUploadV2).not.toHaveBeenCalled();

  const result = await upload(writeOnlyPublicKeyJwk);
  const { descriptor } = await sent(
    vi.mocked(pureUploadV2).mock.calls[0][2] as unknown as FormData
  );
  expect(descriptor.encryptedKeyHeader.type).toBe(12);
  const opened = await openClientLockedKeyHeader(descriptor.encryptedKeyHeader, {
    writeOnlyPrivateKey,
  });
  expect(uint8ArrayToBase64(opened.aesKey)).toBe(uint8ArrayToBase64(result!.keyHeader!.aesKey));
});

test('with the drive key, a deposit option still locks with the drive key', async () => {
  await signIn(ownerDriveKey);
  vi.mocked(pureUploadV2).mockResolvedValue({ file: { fileId, targetDrive: drive } } as never);
  await uploadFile(
    client(owner),
    { transferIv: getRandom16ByteArray(), storageOptions: { drive } },
    metadata(),
    undefined,
    undefined,
    true,
    undefined,
    {
      sealTo: writeOnlyPublicKeyJwk,
    }
  );
  const { descriptor } = await sent(
    vi.mocked(pureUploadV2).mock.calls[0][2] as unknown as FormData
  );
  expect((descriptor.encryptedKeyHeader as EncryptedKeyHeader).type).toBe(13);
});

test('the owner withdraws a share', async () => {
  const { frodo, written } = await ownerShares();
  await withdrawShare(frodo, drive, fileId, circleId);
  expect(written.withdrawn).toBe(true);
});
