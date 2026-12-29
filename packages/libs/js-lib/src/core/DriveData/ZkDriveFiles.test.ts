import { beforeEach, expect, test, vi } from 'vitest';
import { ApiType, DotYouClient } from '../DotYouClient';
import { cbcDecrypt } from '../../helpers/AesEncrypt';
import {
  base64ToUint8Array,
  byteArrayToString,
  getRandom16ByteArray,
  jsonStringify64,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { createExportedEccPair, zkLock } from '../../auth/providers/ZeroKnowledgeKeys';
import { patchFile, uploadFile } from './Upload/DriveFileUploader';
import { sendStoredFile } from './File/DriveFileManager';
import { pureUpdateV2, pureUploadV2 } from './Upload/UploadHelpers';
import {
  PriorityOptions,
  ScheduleOptions,
  SendContents,
  UploadFileMetadata,
} from './Upload/DriveUploadTypes';
import {
  getContentFromHeaderOrPayload,
  getFileHeader,
  getPayloadBytes,
  getThumbBytes,
} from './File/DriveFileProvider';
import {
  getPayloadBytesByUniqueId,
  getThumbBytesByUniqueId,
} from './File/DriveFileByUniqueIdProvider';
import { EncryptedKeyHeader, SecurityGroupType, TargetDrive } from './File/DriveFileTypes';
import { queryBatch } from './Query/DriveQueryService';
import {
  lockZkDriveKeyHeader,
  openClientLockedKeyHeader,
  setZkKeyStorage,
} from './SecurityHelpers';

vi.mock('./Upload/UploadHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./Upload/UploadHelpers')>()),
  pureUploadV2: vi.fn(),
  pureUpdateV2: vi.fn(),
}));

const zkDrive = {
  alias: '9ff813aff2d61e2f9b9db189e72d1a11',
  type: '66ea8355ae4155c39b5a719166b510e3',
};
const otherDrive = {
  alias: 'e8475dc46cb4b6651c2d0dbd0f3aad5f',
  type: '8f448716e34cedf9014145e043ca6612',
};
const fileId = '5a3503d3-c99e-4392-bcf0-8dc0c71919e2';
const driveKey = getRandom16ByteArray();
const appKey = getRandom16ByteArray();
const sharedSecret = new Uint8Array(16).fill(1);
const dotYouClient = new DotYouClient({
  api: ApiType.App,
  hostIdentity: 'frodo.dotyou.cloud',
  sharedSecret,
});

const stored = new Map<string, string>();
beforeEach(async () => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.mocked(pureUploadV2).mockResolvedValue({ file: { fileId, targetDrive: zkDrive } } as never);
  vi.mocked(pureUpdateV2).mockResolvedValue({ file: { fileId, targetDrive: zkDrive } } as never);

  stored.clear();
  setZkKeyStorage({
    get: async (name) => stored.get(name),
    set: async (name, value) => void stored.set(name, value),
    remove: async (name) => void stored.delete(name),
  });
  stored.set('zk-app-key', uint8ArrayToBase64(appKey));
  stored.set(
    'zk-drives',
    JSON.stringify([
      {
        permissionedDrive: { drive: zkDrive, permission: 'readWrite' },
        isZeroKnowledge: true,
        zkAppKeyEncryptedStorageKey: await zkLock(driveKey, appKey),
      },
    ])
  );
});

const preview = { pixelWidth: 1, pixelHeight: 1, contentType: 'image/webp', content: 'AAAA' };
const metadata = (): UploadFileMetadata => ({
  allowDistribution: false,
  isEncrypted: true,
  accessControlList: { requiredSecurityGroup: SecurityGroupType.Owner },
  appData: { fileType: 1, content: '{"note":"secret"}', previewThumbnail: preview },
});
const payloadText = 'a payload long enough to span a few AES blocks, so a range read crosses them';
const payloads = () => [
  {
    key: 'pay_key',
    payload: new Blob([payloadText], { type: 'text/plain' }),
    previewThumbnail: preview,
  },
];
const thumbnails = () => [
  {
    key: 'pay_key',
    payload: new Blob(['thumb'], { type: 'image/webp' }),
    pixelWidth: 10,
    pixelHeight: 10,
  },
];

/** What the server gets: the instructions, the descriptor opened with the shared secret, and the parts */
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
  const payload = new Uint8Array(await (data.get('payload') as File).arrayBuffer());
  const thumbnail = new Uint8Array(await (data.get('thumbnail') as File).arrayBuffer());
  return { instructions, descriptor, payload, thumbnail };
};
const lastUpload = () => sent(vi.mocked(pureUploadV2).mock.calls[0][2] as unknown as FormData);
const updateAt = (i: number) =>
  sent(vi.mocked(pureUpdateV2).mock.calls[i][2] as unknown as FormData);

const upload = (drive: TargetDrive) =>
  uploadFile(
    dotYouClient,
    { transferIv: getRandom16ByteArray(), storageOptions: { drive } },
    metadata(),
    payloads(),
    thumbnails()
  );

const fileKeyOf = (keyHeader: EncryptedKeyHeader) =>
  openClientLockedKeyHeader(keyHeader, { driveKey });

test('an upload to a zero-knowledge drive locks the key header with the drive key; content and payload open with the file key', async () => {
  const result = await upload(zkDrive);
  const { instructions, descriptor, payload, thumbnail } = await lastUpload();

  expect(descriptor.encryptedKeyHeader.type).toBe(13);
  const fileKey = await fileKeyOf(descriptor.encryptedKeyHeader);
  expect(uint8ArrayToBase64(fileKey.aesKey)).toBe(uint8ArrayToBase64(result!.keyHeader!.aesKey));
  expect(uint8ArrayToBase64(fileKey.iv)).toBe(uint8ArrayToBase64(result!.keyHeader!.iv));

  const content = await cbcDecrypt(
    base64ToUint8Array(descriptor.fileMetadata.appData.content),
    fileKey.iv,
    fileKey.aesKey
  );
  expect(byteArrayToString(content)).toBe('{"note":"secret"}');

  // A payload and its thumbnails are under the payload's own IV
  const payloadIv = base64ToUint8Array(instructions.manifest.PayloadDescriptors[0].iv);
  expect(byteArrayToString(await cbcDecrypt(payload, payloadIv, fileKey.aesKey))).toBe(payloadText);
  expect(byteArrayToString(await cbcDecrypt(thumbnail, payloadIv, fileKey.aesKey))).toBe('thumb');

  // The server would keep preview thumbnails as sent, in the clear
  expect(descriptor.fileMetadata.appData.previewThumbnail).toBeUndefined();
  expect(instructions.manifest.PayloadDescriptors[0].previewThumbnail).toBeUndefined();
});

test('an upload to any other drive is as before: the shared secret locks the key header, previews kept', async () => {
  await upload(otherDrive);
  const { instructions, descriptor } = await lastUpload();

  expect(descriptor.encryptedKeyHeader.type).toBe(11);
  expect(descriptor.fileMetadata.appData.previewThumbnail).toEqual(preview);
  expect(instructions.manifest.PayloadDescriptors[0].previewThumbnail).toEqual(preview);
});

test("a device without the drive's key can't write an encrypted file there", async () => {
  stored.delete('zk-app-key');
  await expect(upload(zkDrive)).rejects.toThrow(/no key for the zero-knowledge drive/);
  expect(pureUploadV2).not.toHaveBeenCalled();
});

test('every update keeps the file key, with a fresh IV for the content and every payload', async () => {
  const fileKey = { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() };
  const stored = await lockZkDriveKeyHeader(fileKey, driveKey);
  const update = () =>
    patchFile(
      dotYouClient,
      { ...stored, type: 'zkDrive' },
      { file: { fileId, targetDrive: zkDrive }, versionTag: 'tag', locale: 'local' },
      metadata(),
      payloads(),
      thumbnails()
    );

  await update();
  await update();
  const sends = [await updateAt(0), await updateAt(1)];

  const ivs = [uint8ArrayToBase64(fileKey.iv)];
  for (const { instructions, descriptor, payload } of sends) {
    expect(descriptor.encryptedKeyHeader.type).toBe(13);
    const opened = await fileKeyOf(descriptor.encryptedKeyHeader);
    expect(uint8ArrayToBase64(opened.aesKey)).toBe(uint8ArrayToBase64(fileKey.aesKey));

    const payloadIv = instructions.manifest.PayloadDescriptors[0].iv;
    ivs.push(uint8ArrayToBase64(opened.iv), payloadIv);
    expect(
      byteArrayToString(await cbcDecrypt(payload, base64ToUint8Array(payloadIv), fileKey.aesKey))
    ).toBe(payloadText);
  }
  expect(new Set(ivs).size).toBe(ivs.length);
});

/** The server's answers for the file just uploaded: its stored header, and its payload and thumbnail without a key header */
const serveUploadedFile = async () => {
  await upload(zkDrive);
  const { instructions, descriptor, payload, thumbnail } = await lastUpload();
  const header = {
    fileId,
    fileMetadata: {
      ...descriptor.fileMetadata,
      versionTag: 'tag',
      payloads: [{ key: 'pay_key', iv: instructions.manifest.PayloadDescriptors[0].iv }],
    },
    // As the server returns a stored key header: base64, the type by name
    sharedSecretEncryptedKeyHeader: { ...descriptor.encryptedKeyHeader, type: 'zkDrive' },
  };
  const bytes = (data: Uint8Array) => ({
    data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    headers: { payloadencrypted: 'True', decryptedcontenttype: 'text/plain' },
  });
  const get = vi.fn(async (url: string) => {
    if (url.endsWith('/header')) return { data: structuredClone(header) };
    if (url.includes('/thumb')) return bytes(thumbnail);
    const range = url.match(/\/payload\/pay_key\/(\d+)\/(\d+)/);
    if (range) return bytes(payload.slice(+range[1], +range[1] + +range[2]));
    return bytes(payload);
  });
  // A deposit sealed to a key this device doesn't hold, beside the file it can open
  const unopenable = {
    ...structuredClone(header),
    fileId: 'deposit',
    sharedSecretEncryptedKeyHeader: { ...header.sharedSecretEncryptedKeyHeader, type: 'sealed' },
  };
  const post = vi.fn(async () => ({
    data: { searchResults: [structuredClone(header), unopenable] },
  }));
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({
    get,
    post,
  } as unknown as ReturnType<DotYouClient['createAxiosClient']>);
  return { get, header };
};

test('a query page keeps a deposit this device can not open, without content, and decrypts the rest', async () => {
  await serveUploadedFile();

  const page = await queryBatch(dotYouClient, { targetDrive: zkDrive }, undefined, {
    decrypt: true,
  });
  expect(
    page.searchResults.map((file) => [file.fileId, file.fileMetadata.appData.content])
  ).toEqual([
    [fileId, '{"note":"secret"}'],
    ['deposit', undefined],
  ]);
});

const servePost = (data: unknown) => {
  const post = vi.fn(async () => ({ data }));
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({ post } as unknown as ReturnType<
    DotYouClient['createAxiosClient']
  >);
  return post;
};

/** A page of these files, as the server gives them, read decrypted */
const queryOf = (...searchResults: unknown[]) => {
  servePost({ searchResults });
  return queryBatch(dotYouClient, { targetDrive: zkDrive }, undefined, { decrypt: true });
};

test("a drive's own file that doesn't open with its key still fails the read: that is no deposit to skip", async () => {
  const { header } = await serveUploadedFile();
  header.sharedSecretEncryptedKeyHeader = {
    ...(await lockZkDriveKeyHeader(
      { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() },
      getRandom16ByteArray()
    )),
    type: 'zkDrive',
  };
  await expect(queryOf(header)).rejects.toThrow();
});

test("somebody else's file with unreadable content stays in the page without it; an own one fails the read", async () => {
  const { header } = await serveUploadedFile();
  const queryWithUnreadable = (senderOdinId: string) => {
    const unreadable = structuredClone(header);
    unreadable.fileId = 'unreadable';
    unreadable.fileMetadata = {
      ...unreadable.fileMetadata,
      senderOdinId,
      appData: { ...header.fileMetadata.appData, content: 'bm90IGNpcGhlcnRleHQ=' },
    };
    return queryOf(unreadable, structuredClone(header));
  };

  const page = await queryWithUnreadable('sam.dotyou.cloud');
  expect(
    page.searchResults.map((file) => [file.fileId, file.fileMetadata.appData.content])
  ).toEqual([
    ['unreadable', undefined],
    [fileId, '{"note":"secret"}'],
  ]);

  await expect(queryWithUnreadable('frodo.dotyou.cloud')).rejects.toThrow(/Decryption failed/);
});

test('a payload read given the header the caller holds fetches no header', async () => {
  const { get, header } = await serveUploadedFile();
  const headerReads = () =>
    get.mock.calls.map(([url]) => url).filter((url) => url.endsWith('/header')).length;

  const read = await getPayloadBytes(dotYouClient, zkDrive, fileId, 'pay_key', {
    header: header as never,
  });
  expect(byteArrayToString(read!.bytes)).toBe(payloadText);
  expect(headerReads()).toBe(0);

  // A given header without the payload is older than it: the current one is fetched
  const older = { ...header, fileMetadata: { ...header.fileMetadata, payloads: [] } };
  const again = await getPayloadBytes(dotYouClient, zkDrive, fileId, 'pay_key', {
    header: older as never,
  });
  expect(byteArrayToString(again!.bytes)).toBe(payloadText);
  expect(headerReads()).toBe(1);
});

test('a file on a zero-knowledge drive reads back: header, payload, a range of it, and a thumbnail', async () => {
  const { get } = await serveUploadedFile();

  const header = await getFileHeader(dotYouClient, zkDrive, fileId);
  expect(header?.fileMetadata.appData.content).toEqual({ note: 'secret' });

  const full = await getPayloadBytes(dotYouClient, zkDrive, fileId, 'pay_key');
  expect(byteArrayToString(full!.bytes)).toBe(payloadText);

  const ranged = await getPayloadBytes(dotYouClient, zkDrive, fileId, 'pay_key', {
    chunkStart: 40,
    chunkEnd: 70,
  });
  expect(byteArrayToString(ranged!.bytes)).toBe(payloadText.slice(40, 70));

  // Ranges starting in the first 32 bytes, where the IV is the payload's own
  for (const chunkStart of [0, 5, 20]) {
    const options = { chunkStart, chunkEnd: chunkStart + 20, decrypt: true };
    const expected = payloadText.slice(chunkStart, chunkStart + 20);
    get.mockClear();
    const read = await getPayloadBytes(dotYouClient, zkDrive, fileId, 'pay_key', options);
    expect(byteArrayToString(read!.bytes), `from ${chunkStart}`).toBe(expected);
    expect(get.mock.calls[0][0]).toMatch(/\/payload\/pay_key\/0\/\d+$/);
    const byUid = await getPayloadBytesByUniqueId(dotYouClient, zkDrive, 'uid', 'pay_key', options);
    expect(byteArrayToString(byUid!.bytes), `by unique id from ${chunkStart}`).toBe(expected);
  }

  const thumb = await getThumbBytes(dotYouClient, zkDrive, fileId, 'pay_key', 10, 10);
  expect(byteArrayToString(thumb!.bytes)).toBe('thumb');

  const byUid = await getPayloadBytesByUniqueId(dotYouClient, zkDrive, 'uid', 'pay_key');
  expect(byteArrayToString(byUid!.bytes)).toBe(payloadText);
  const thumbByUid = await getThumbBytesByUniqueId(dotYouClient, zkDrive, 'uid', 'pay_key', 10, 10);
  expect(byteArrayToString(thumbByUid!.bytes)).toBe('thumb');
});

test('without the app key the file reads as locked, as before', async () => {
  await serveUploadedFile();
  stored.delete('zk-app-key');

  await expect(getFileHeader(dotYouClient, zkDrive, fileId)).rejects.toThrow();
  const { fileMetadata, sharedSecretEncryptedKeyHeader } = (await getFileHeader(
    dotYouClient,
    zkDrive,
    fileId,
    { decrypt: false }
  ))!;
  expect(
    await getContentFromHeaderOrPayload(
      dotYouClient,
      zkDrive,
      { fileId, fileMetadata, sharedSecretEncryptedKeyHeader },
      true
    )
  ).toBeNull();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await getPayloadBytes(dotYouClient, zkDrive, fileId, 'pay_key')).toBeNull();
});

test('a payload read on any other drive asks for no header and no zero-knowledge key', async () => {
  const get = vi.fn(async () => ({
    data: stringToUint8Array('plain').buffer,
    headers: { payloadencrypted: 'False' },
  }));
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({ get } as unknown as ReturnType<
    DotYouClient['createAxiosClient']
  >);

  const read = await getPayloadBytes(dotYouClient, otherDrive, fileId, 'pay_key');
  expect(byteArrayToString(read!.bytes)).toBe('plain');
  expect(get).toHaveBeenCalledOnce();
});

const sendTo = (...recipients: string[]) => ({
  recipients,
  schedule: ScheduleOptions.SendLater,
  priority: PriorityOptions.High,
  sendContents: SendContents.All,
});

test('a new file is sealed for each recipient named, under its own IV', async () => {
  const [sam, merry] = [await createExportedEccPair(), await createExportedEccPair()];
  const transitOptions = sendTo('sam.dotyou.cloud', 'merry.dotyou.cloud', 'pippin.dotyou.cloud');

  const result = await uploadFile(
    dotYouClient,
    { storageOptions: { drive: zkDrive }, transitOptions },
    metadata(),
    payloads(),
    thumbnails(),
    true,
    undefined,
    {
      sealToRecipients: {
        'Sam.dotyou.cloud': sam.publicKeyJwk,
        'merry.dotyou.cloud': merry.publicKeyJwk,
      },
    }
  );

  const { instructions, descriptor } = await lastUpload();
  expect(descriptor.encryptedKeyHeader.type).toBe(13);
  const { recipientKeyHeaders, ...sentOptions } = instructions.transitOptions;
  expect(sentOptions).toEqual(transitOptions);
  expect(Object.keys(recipientKeyHeaders).sort()).toEqual([
    'merry.dotyou.cloud',
    'sam.dotyou.cloud',
  ]);
  for (const [name, { privateKeyPkcs8 }] of [
    ['sam.dotyou.cloud', sam],
    ['merry.dotyou.cloud', merry],
  ] as const) {
    const sealed = recipientKeyHeaders[name];
    expect(sealed.type).toBe(12);
    expect(sealed.iv).toBe(descriptor.encryptedKeyHeader.iv);
    expect(
      await openClientLockedKeyHeader(sealed, { writeOnlyPrivateKey: privateKeyPkcs8 })
    ).toEqual(result!.keyHeader);
  }
});

test('an update is sealed for its recipients under its new IV, an overwrite too', async () => {
  const sam = await createExportedEccPair();
  const fileKey = { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() };
  const storedKeyHeader = { ...(await lockZkDriveKeyHeader(fileKey, driveKey)), type: 'zkDrive' };
  const options = { sealToRecipients: { 'sam.dotyou.cloud': sam.publicKeyJwk } };

  await patchFile(
    dotYouClient,
    storedKeyHeader,
    {
      file: { fileId, targetDrive: zkDrive },
      versionTag: 'tag',
      locale: 'local',
      recipients: ['sam.dotyou.cloud'],
    },
    metadata(),
    payloads(),
    thumbnails(),
    undefined,
    undefined,
    options
  );

  vi.spyOn(DotYouClient.prototype, 'createAxiosClient').mockReturnValue({
    get: vi.fn().mockResolvedValue({
      data: {
        fileId,
        fileState: 'active',
        sharedSecretEncryptedKeyHeader: storedKeyHeader,
        fileMetadata: { isEncrypted: true, versionTag: 'tag', payloads: [], appData: {} },
        serverMetadata: {},
      },
    }),
  } as never);
  await uploadFile(
    dotYouClient,
    {
      storageOptions: { drive: zkDrive, overwriteFileId: fileId },
      transitOptions: sendTo('sam.dotyou.cloud'),
    },
    metadata(),
    payloads(),
    thumbnails(),
    true,
    undefined,
    options
  );

  for (const { instructions, descriptor } of [await updateAt(0), await updateAt(1)]) {
    expect(instructions.recipients).toEqual(['sam.dotyou.cloud']);
    const sealed = instructions.recipientKeyHeaders['sam.dotyou.cloud'];
    expect(sealed.iv).toBe(descriptor.encryptedKeyHeader.iv);
    expect(sealed.iv).not.toBe(uint8ArrayToBase64(fileKey.iv));
    const opened = await openClientLockedKeyHeader(sealed, {
      writeOnlyPrivateKey: sam.privateKeyPkcs8,
    });
    expect(uint8ArrayToBase64(opened.aesKey)).toBe(uint8ArrayToBase64(fileKey.aesKey));
    expect(uint8ArrayToBase64(opened.iv)).toBe(sealed.iv);
  }
});

test('a file that is not encrypted has no key to seal', async () => {
  const transitOptions = sendTo('sam.dotyou.cloud');
  await uploadFile(
    dotYouClient,
    { storageOptions: { drive: otherDrive }, transitOptions },
    metadata(),
    payloads(),
    thumbnails(),
    false,
    undefined,
    { sealToRecipients: { 'sam.dotyou.cloud': (await createExportedEccPair()).publicKeyJwk } }
  );
  expect((await lastUpload()).instructions.transitOptions).toEqual(transitOptions);
});

test("a recipient whose key can't be used is left out, and the others still get the file", async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await uploadFile(
    dotYouClient,
    {
      storageOptions: { drive: zkDrive },
      transitOptions: sendTo('sam.dotyou.cloud', 'pippin.dotyou.cloud'),
    },
    metadata(),
    payloads(),
    thumbnails(),
    true,
    undefined,
    {
      sealToRecipients: {
        'sam.dotyou.cloud': (await createExportedEccPair()).publicKeyJwk,
        'pippin.dotyou.cloud': '',
      },
    }
  );

  const { transitOptions } = (await lastUpload()).instructions;
  expect(transitOptions.recipients).toEqual(['sam.dotyou.cloud', 'pippin.dotyou.cloud']);
  expect(Object.keys(transitOptions.recipientKeyHeaders)).toEqual(['sam.dotyou.cloud']);
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('pippin.dotyou.cloud'),
    expect.anything()
  );
});

test('a stored file is sent again under its own key and IV, sealed for each recipient named', async () => {
  const { header } = await serveUploadedFile();
  const post = servePost({ recipientStatus: { 'sam.dotyou.cloud': 'enqueued' } });
  const sam = await createExportedEccPair();
  const appNotificationOptions = { appId: 'app', typeId: 'type', tagId: 'tag', silent: false };

  const result = await sendStoredFile(
    dotYouClient,
    zkDrive,
    header as never,
    ['sam.dotyou.cloud'],
    {
      sealToRecipients: {
        'Sam.dotyou.cloud': sam.publicKeyJwk,
        'merry.dotyou.cloud': (await createExportedEccPair()).publicKeyJwk,
      },
      appNotificationOptions,
    }
  );

  expect(result.recipientStatus).toEqual({ 'sam.dotyou.cloud': 'enqueued' });
  const [url, body] = post.mock.calls[0] as unknown as [string, Record<string, unknown>];
  expect(url).toBe(`/drives/${zkDrive.alias}/files/${fileId}/send`);
  const { recipientKeyHeaders, ...rest } = JSON.parse(jsonStringify64(body));
  expect(rest).toEqual({
    recipients: ['sam.dotyou.cloud'],
    useAppNotification: true,
    appNotificationOptions,
  });
  // The server refuses a key for somebody it isn't sent to
  expect(Object.keys(recipientKeyHeaders)).toEqual(['sam.dotyou.cloud']);
  const sealed = recipientKeyHeaders['sam.dotyou.cloud'];
  expect(sealed.type).toBe(12);
  const opened = await openClientLockedKeyHeader(sealed, {
    writeOnlyPrivateKey: sam.privateKeyPkcs8,
  });
  expect(opened).toEqual(await fileKeyOf(header.sharedSecretEncryptedKeyHeader as never));
});

test('a stored file is sent without keys when none are given: the server locks its key if it can', async () => {
  const post = servePost({ recipientStatus: {} });

  await sendStoredFile(
    dotYouClient,
    otherDrive,
    { fileId, fileMetadata: { isEncrypted: true } } as never,
    ['sam.dotyou.cloud']
  );

  const [, body] = post.mock.calls[0] as unknown as [string, Record<string, unknown>];
  expect(JSON.parse(jsonStringify64(body))).toEqual({
    recipients: ['sam.dotyou.cloud'],
    useAppNotification: false,
  });
});
