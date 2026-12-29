import { beforeEach, expect, test, vi } from 'vitest';
import { ApiType, DotYouClient } from '../../DotYouClient';
import { encryptKeyHeader } from '../SecurityHelpers';
import { getRandom16ByteArray } from '../../../helpers/DataUtil';
import { patchFile, uploadFile } from './DriveFileUploader';
import { pureUpdateOverPeerV2, pureUpdateV2, pureUpload, pureUploadV2 } from './UploadHelpers';
import { getFileHeader } from '../File/DriveFileProvider';
import { deleteFile } from '../File/DriveFileManager';
import { UploadFileMetadata, UploadInstructionSet } from './DriveUploadTypes';
import { HomebaseFile, SecurityGroupType } from '../File/DriveFileTypes';

vi.mock('./UploadHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./UploadHelpers')>()),
  pureUpload: vi.fn(),
  pureUploadV2: vi.fn(),
  pureUpdateV2: vi.fn(),
  pureUpdateOverPeerV2: vi.fn(),
}));
vi.mock('../File/DriveFileProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../File/DriveFileProvider')>()),
  getFileHeader: vi.fn(),
}));
vi.mock('../File/DriveFileManager', () => ({ deleteFile: vi.fn().mockResolvedValue(true) }));

const drive = {
  alias: 'e8475dc46cb4b6651c2d0dbd0f3aad5f',
  type: '8f448716e34cedf9014145e043ca6612',
};
const fileId = '5a3503d3-c99e-4392-bcf0-8dc0c71919e2';
const dotYouClient = new DotYouClient({
  api: ApiType.App,
  hostIdentity: 'frodo.dotyou.cloud',
  sharedSecret: new Uint8Array(16).fill(1),
});
const instructions: UploadInstructionSet = {
  transferIv: getRandom16ByteArray(),
  storageOptions: { drive, overwriteFileId: fileId },
};
const metadata = (versionTag?: string): UploadFileMetadata => ({
  versionTag,
  allowDistribution: false,
  isEncrypted: false,
  accessControlList: { requiredSecurityGroup: SecurityGroupType.Owner },
  appData: { fileType: 1, content: 'content' },
});
const payload = (key: string) => ({ key, payload: new Blob(['bytes'], { type: 'text/plain' }) });

const existingFile = async (isEncrypted: boolean) =>
  ({
    fileId,
    sharedSecretEncryptedKeyHeader: isEncrypted
      ? await encryptKeyHeader(
          dotYouClient,
          { aesKey: new Uint8Array(16).fill(2), iv: getRandom16ByteArray() },
          getRandom16ByteArray()
        )
      : undefined,
    fileMetadata: {
      isEncrypted,
      versionTag: 'server-tag',
      payloads: [{ key: 'keep_key' }, { key: 'drop_key' }],
    },
  }) as unknown as HomebaseFile;

const updateResult = { file: { fileId, targetDrive: drive }, newVersionTag: 'new-tag' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(pureUpdateV2).mockResolvedValue(updateResult as never);
  vi.mocked(pureUploadV2).mockResolvedValue({
    file: { fileId: 'new-id', targetDrive: drive },
  } as never);
  vi.mocked(pureUpload).mockResolvedValue({ file: { fileId, targetDrive: drive } } as never);
});

const sentInstructions = async (data: FormData) =>
  JSON.parse(await (data.get('instructions') as File).text());
const lastUpdateData = () => vi.mocked(pureUpdateV2).mock.calls[0][2] as unknown as FormData;

test('an overwrite goes to PATCH and deletes the payloads not sent again', async () => {
  vi.mocked(getFileHeader).mockResolvedValue(await existingFile(false));

  const result = await uploadFile(
    dotYouClient,
    instructions,
    metadata('my-tag'),
    [payload('keep_key')],
    undefined,
    false
  );

  expect(pureUploadV2).not.toHaveBeenCalled();
  expect(deleteFile).not.toHaveBeenCalled();
  expect(vi.mocked(pureUpdateV2).mock.calls[0][1]).toEqual({ fileId, targetDrive: drive });
  expect(result?.file.fileId).toBe(fileId);

  const operations = (await sentInstructions(lastUpdateData())).manifest.PayloadDescriptors;
  expect(operations.map((op: { payloadKey: string }) => op.payloadKey).sort()).toEqual([
    'drop_key',
    'keep_key',
  ]);
});

test('an overwrite with no version tag uses the one on the server', async () => {
  vi.mocked(getFileHeader).mockResolvedValue(await existingFile(false));

  await uploadFile(dotYouClient, instructions, metadata(), [], undefined, false);

  expect((await sentInstructions(lastUpdateData())).versionTag).toBe('server-tag');
});

test('an encrypted overwrite keeps the key of the file and returns it', async () => {
  vi.mocked(getFileHeader).mockResolvedValue(await existingFile(true));

  const result = await uploadFile(
    dotYouClient,
    instructions,
    metadata('my-tag'),
    undefined,
    undefined,
    true
  );

  expect(pureUpdateV2).toHaveBeenCalled();
  expect(result?.keyHeader?.aesKey).toEqual(new Uint8Array(16).fill(2));
});

test('switching encryption overwrites the file in place on V1, deleting nothing', async () => {
  vi.mocked(getFileHeader).mockResolvedValue(await existingFile(true));

  const result = await uploadFile(
    dotYouClient,
    instructions,
    metadata('server-tag'),
    undefined,
    undefined,
    false
  );

  expect(deleteFile).not.toHaveBeenCalled();
  expect(pureUpdateV2).not.toHaveBeenCalled();
  expect(pureUploadV2).not.toHaveBeenCalled();
  expect(pureUpload).toHaveBeenCalledOnce();
  const sent = await sentInstructions(
    vi.mocked(pureUpload).mock.calls[0][1] as unknown as FormData
  );
  expect(sent.storageOptions.overwriteFileId).toBe(fileId);
  expect(result?.file.fileId).toBe(fileId);
});

test('switching encryption hands a version conflict to the caller', async () => {
  vi.mocked(getFileHeader).mockResolvedValue(await existingFile(true));
  const onVersionConflict = vi.fn();

  await uploadFile(
    dotYouClient,
    instructions,
    metadata('stale-tag'),
    undefined,
    undefined,
    false,
    onVersionConflict
  );

  expect(vi.mocked(pureUpload).mock.calls[0][3]).toBe(onVersionConflict);
  expect(deleteFile).not.toHaveBeenCalled();
});

test('an overwrite refuses a caller-supplied aesKey', async () => {
  await expect(
    uploadFile(dotYouClient, instructions, metadata(), [], undefined, true, undefined, {
      aesKey: new Uint8Array(16).fill(3),
    })
  ).rejects.toThrow('aesKey');
  expect(getFileHeader).not.toHaveBeenCalled();
});

const peerUpdate = {
  transferIv: getRandom16ByteArray(),
  locale: 'peer',
  file: { globalTransitId: 'a-gtid', targetDrive: drive },
  versionTag: 'a-tag',
} as const;

test('a peer update goes to the V2 peer route, naming its one recipient', async () => {
  vi.mocked(pureUpdateOverPeerV2).mockResolvedValue(updateResult as never);

  const result = await patchFile(
    dotYouClient,
    undefined,
    { ...peerUpdate, recipients: ['sam.dotyou.cloud'], systemFileType: 'Comment' },
    metadata('a-tag')
  );

  expect(pureUpdateV2).not.toHaveBeenCalled();
  const [, recipient, file, data, systemFileType] = vi.mocked(pureUpdateOverPeerV2).mock.calls[0];
  expect(recipient).toBe('sam.dotyou.cloud');
  expect(file).toEqual(peerUpdate.file);
  expect(systemFileType).toBe('Comment');
  expect((await sentInstructions(data)).locale).toBe('peer');
  expect(result).toBe(updateResult);
});

test.each([[undefined], [[]], [['sam.dotyou.cloud', 'frodo.dotyou.cloud']]])(
  'a peer update refuses recipients %j: the route names exactly one',
  async (recipients) => {
    await expect(
      patchFile(dotYouClient, undefined, { ...peerUpdate, recipients }, metadata('a-tag'))
    ).rejects.toThrow('exactly one recipient');
    expect(pureUpdateOverPeerV2).not.toHaveBeenCalled();
  }
);

test('a local update stays on the V2 route by file id, recipients or not', async () => {
  await patchFile(
    dotYouClient,
    undefined,
    {
      transferIv: getRandom16ByteArray(),
      locale: 'local',
      file: { fileId, targetDrive: drive },
      versionTag: 'a-tag',
      recipients: ['sam.dotyou.cloud', 'frodo.dotyou.cloud'],
    },
    metadata('a-tag')
  );

  expect(pureUpdateV2).toHaveBeenCalledOnce();
  expect(pureUpdateOverPeerV2).not.toHaveBeenCalled();
});

test('a new file still goes to the V2 create route', async () => {
  await uploadFile(
    dotYouClient,
    { ...instructions, storageOptions: { drive } },
    metadata(),
    [],
    undefined,
    false
  );

  expect(getFileHeader).not.toHaveBeenCalled();
  expect(pureUploadV2).toHaveBeenCalledOnce();
});

test('an overwrite that switches encryption on refuses keys to seal for recipients, which V1 cannot send', async () => {
  vi.mocked(getFileHeader).mockResolvedValue(await existingFile(false));
  const overwrite = (sealToRecipients: Record<string, string>) =>
    uploadFile(
      dotYouClient,
      instructions,
      metadata('my-tag'),
      undefined,
      undefined,
      true,
      undefined,
      { sealToRecipients }
    );

  await expect(overwrite({ 'sam.dotyou.cloud': '{}' })).rejects.toThrow(/cannot be sealed/);
  expect(pureUpload).not.toHaveBeenCalled();

  await overwrite({});
  expect(pureUpload).toHaveBeenCalledOnce();
});
