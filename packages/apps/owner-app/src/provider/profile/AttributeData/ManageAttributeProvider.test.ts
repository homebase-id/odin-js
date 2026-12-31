import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiType, DotYouClient, patchFile, uploadFile } from '@homebase-id/js-lib/core';
import type { HomebaseFile, NewHomebaseFile } from '@homebase-id/js-lib/core';
import type { Attribute } from '@homebase-id/js-lib/profile';
import { saveProfileAttribute } from './ManageAttributeProvider';

vi.mock('@homebase-id/js-lib/core', async (original) => ({
  ...(await original<object>()),
  uploadFile: vi.fn(),
  patchFile: vi.fn(),
}));

const client = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
const SMALL = 'short';
const LARGE = 'long '.repeat(3000);

const attribute = (text: string, isEncrypted: boolean) => ({
  fileMetadata: {
    appData: {
      content: { id: 'a', profileId: 'b', type: 'c', sectionId: 'd', priority: 1, data: { text } },
    },
  },
  serverMetadata: {
    accessControlList: { requiredSecurityGroup: isEncrypted ? 'connected' : 'anonymous' },
  },
});
const existing = (text: string, isEncrypted: boolean, payloads: { key: string }[]) => {
  const file = attribute(text, isEncrypted);
  const keyHeader = { encryptionVersion: 1, type: 'aes', iv: 'header-iv', encryptedAesKey: 'key' };
  return {
    ...file,
    fileId: 'file',
    sharedSecretEncryptedKeyHeader: isEncrypted ? keyHeader : undefined,
    fileMetadata: {
      ...file.fileMetadata,
      versionTag: 'v1',
      isEncrypted,
      payloads,
    },
  } as unknown as HomebaseFile<Attribute>;
};
const textIn = async (payload: { payload: Blob }) =>
  JSON.parse(await payload.payload.text()).data.text;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(uploadFile).mockResolvedValue({ file: { fileId: 'file' } } as never);
  vi.mocked(patchFile).mockResolvedValue({ newVersionTag: 'v2' } as never);
});

describe.each([
  ['public', false],
  ['encrypted', true],
])('an attribute that is %s', (_, isEncrypted) => {
  it('goes into one payload when it is new and large', async () => {
    const isNew = attribute(LARGE, isEncrypted) as unknown as NewHomebaseFile<Attribute>;
    isNew.fileMetadata.appData.content.id = '';
    await saveProfileAttribute(client, isNew);
    const [, , metadata, payloads] = vi.mocked(uploadFile).mock.calls[0];
    expect(metadata.appData.content).toBeUndefined();
    expect(payloads?.map(({ key }) => key)).toEqual(['dflt_key']);
    expect(await textIn(payloads![0])).toBe(LARGE);
  });

  it.each([
    ['was large', [{ key: 'headr_key' }, { key: 'dflt_key' }]],
    ['was small', [{ key: 'headr_key' }]],
  ])('goes into one payload when it is large and %s', async (_, payloadsBefore) => {
    await saveProfileAttribute(client, existing(LARGE, isEncrypted, payloadsBefore));
    const [, keyHeader, , metadata, payloads, , deleted] = vi.mocked(patchFile).mock.calls[0];
    expect(metadata.appData.content).toBeUndefined();
    expect(payloads?.map(({ key }) => key)).toEqual(['dflt_key']);
    expect(await textIn(payloads![0])).toBe(LARGE);
    expect(deleted).toEqual([]);
    // The header's key opens only with the header's own iv
    expect(keyHeader && 'iv' in keyHeader && keyHeader.iv).toBe(
      isEncrypted ? 'header-iv' : undefined
    );
  });

  it('stays in the header when it is small, and takes the payload it had away', async () => {
    const payloadsBefore = [{ key: 'headr_key' }, { key: 'dflt_key' }];
    await saveProfileAttribute(client, existing(SMALL, isEncrypted, payloadsBefore));
    const [, , , metadata, payloads, , deleted] = vi.mocked(patchFile).mock.calls[0];
    expect(JSON.parse(metadata.appData.content as string).data.text).toBe(SMALL);
    expect(payloads).toEqual([]);
    expect(deleted).toEqual([{ key: 'dflt_key' }]);
  });

  it('takes the payload away when it was saved large just before, from the same page', async () => {
    const before = existing(LARGE, isEncrypted, [{ key: 'headr_key' }]);
    const saved = (await saveProfileAttribute(client, before)) as HomebaseFile<Attribute>;
    saved.fileMetadata.appData.content.data = { text: SMALL };
    await saveProfileAttribute(client, saved);
    expect(vi.mocked(patchFile).mock.calls[1][6]).toEqual([{ key: 'dflt_key' }]);
  });
});
