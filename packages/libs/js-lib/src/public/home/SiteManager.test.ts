import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiType,
  DotYouClient,
  getFileHeader,
  getPayloadAsJson,
  patchFile,
  queryBatch,
  uploadFile,
} from '../../core/core';
import { getProfileAttributes } from '../../profile/profile';
import { HomePageConfig } from './HomeTypes';
import {
  activateClassic,
  activateSite,
  getOwnSite,
  getOwnSites,
  type OwnSite,
  saveOwnSite,
} from './SiteManager';

vi.mock('../../core/core', async (original) => ({
  ...(await original<object>()),
  getFileHeader: vi.fn(),
  getPayloadAsJson: vi.fn(),
  patchFile: vi.fn(),
  queryBatch: vi.fn(),
  uploadFile: vi.fn(),
}));
vi.mock('../../profile/profile', async (original) => ({
  ...(await original<object>()),
  getProfileAttributes: vi.fn(),
}));

const client = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
const picture = { pixelWidth: 9, pixelHeight: 20, contentType: 'image/webp', content: 'AAAA' };
const small = { pages: [{ address: 'home', blocks: [] }] };
const large = { pages: [{ address: 'home', title: 'æ'.repeat(4000), blocks: [] }] };
const textOf = (payload: { payload: Blob }) => payload.payload.text();

// The file as the server gives it back, from what was uploaded
const stored = async () => {
  const [, , metadata, payloads] = vi.mocked(uploadFile).mock.calls[0];
  const file = {
    fileId: 'site-1',
    fileMetadata: {
      ...metadata,
      updated: 5,
      payloads: payloads?.map(({ key }) => ({ key })),
      appData: { ...metadata.appData, content: JSON.parse(metadata.appData.content as string) },
    },
  };
  vi.mocked(getFileHeader).mockResolvedValue(file as never);
  if (payloads?.[0])
    vi.mocked(getPayloadAsJson).mockResolvedValue(JSON.parse(await textOf(payloads[0])));
  return file;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(uploadFile).mockResolvedValue({
    file: { fileId: 'site-1' },
    newVersionTag: 'v2',
  } as never);
});

describe('a site of the owner', () => {
  it.each([
    ['in the header', small, 0],
    ['in a payload when it is large', large, 1],
  ])('is saved %s, and read back the same', async (_, site, payloads) => {
    const content: OwnSite = { name: 'The shop', template: 'business', site };
    const saved = await saveOwnSite(client, content, { previewThumbnail: picture });
    expect(saved).toEqual({ fileId: 'site-1', versionTag: 'v2' });

    const file = await stored();
    expect(file.fileMetadata.payloads).toHaveLength(payloads);
    // A list needs nothing but the header
    expect(file.fileMetadata.appData.content).toMatchObject({
      name: 'The shop',
      template: 'business',
    });
    expect(file.fileMetadata.appData.previewThumbnail).toBe(picture);
    expect('site' in file.fileMetadata.appData.content).toBe(!payloads);
    if (payloads)
      expect(
        Object.keys(
          (await getPayloadAsJson(client, HomePageConfig.HomepageTargetDrive, '', '')) as object
        )
      ).toEqual(['site']);

    expect((await getOwnSite(client, 'site-1'))?.fileMetadata.appData.content).toEqual(content);
  });

  it('is private: encrypted, and for the owner only', async () => {
    await saveOwnSite(client, { name: 'A', site: small });
    const [, instructions, metadata, , , encrypt] = vi.mocked(uploadFile).mock.calls[0];
    expect(encrypt).toBe(true);
    expect(metadata).toMatchObject({
      isEncrypted: true,
      allowDistribution: false,
      accessControlList: { requiredSecurityGroup: 'owner' },
      appData: { fileType: 7310 },
    });
    expect(instructions.storageOptions).toMatchObject({
      drive: HomePageConfig.HomepageTargetDrive,
      overwriteFileId: undefined,
    });
  });

  it('is replaced in place, unless it changed since', async () => {
    await saveOwnSite(client, { name: 'A', site: small }, { fileId: 'site-1', versionTag: 'v1' });
    const [, instructions, metadata] = vi.mocked(uploadFile).mock.calls[0];
    expect(instructions.storageOptions?.overwriteFileId).toBe('site-1');
    expect(metadata.versionTag).toBe('v1');
  });

  it('is listed from the headers alone', async () => {
    const file = (fileId: string, content: string) => ({
      fileId,
      fileMetadata: { appData: { content, previewThumbnail: picture } },
    });
    vi.mocked(queryBatch).mockResolvedValue({
      searchResults: [
        file('1', JSON.stringify({ name: 'A', template: 'links', site: small })),
        file('2', JSON.stringify({ name: 'B' })),
      ],
    } as never);
    const sites = await getOwnSites(client);
    expect(sites.map(({ fileMetadata }) => fileMetadata.appData)).toEqual([
      { content: { name: 'A', template: 'links' }, previewThumbnail: picture },
      { content: { name: 'B', template: undefined }, previewThumbnail: picture },
    ]);
    expect(vi.mocked(queryBatch).mock.calls[0][1]).toMatchObject({ fileType: [7310] });
    expect(getPayloadAsJson).not.toHaveBeenCalled();
  });

  it('is not any other file of the drive', async () => {
    vi.mocked(getFileHeader).mockResolvedValue({
      fileMetadata: { appData: { fileType: 77, content: {} } },
    } as never);
    expect(await getOwnSite(client, 'theme')).toBeNull();
    vi.mocked(getFileHeader).mockResolvedValue(null);
    expect(await getOwnSite(client, 'gone')).toBeNull();
  });
});

describe('activating', () => {
  const data = {
    themeId: '222',
    tabs: 'true',
    tabsOrder: ['Links', 'Posts'],
    headerImageKey: 'headr_key',
    favicon: { fileKey: 'fvcn_key' },
    cardDesign: '{}',
  };
  const theme = (more: object = {}, payloads: string[] = []) => ({
    fileId: 'theme-file',
    serverMetadata: { accessControlList: { requiredSecurityGroup: 'anonymous' } },
    fileMetadata: {
      versionTag: 'v1',
      isEncrypted: false,
      payloads: ['headr_key', 'fvcn_key', ...payloads].map((key) => ({ key })),
      appData: {
        uniqueId: 'theme',
        tags: ['a', 'b'],
        fileType: 77,
        groupId: 'g',
        previewThumbnail: picture,
        content: { id: 'theme', type: 't', priority: 1000, data: { ...data, ...more } },
      },
    },
  });
  const themes = (...all: object[]) =>
    all.forEach((one) => vi.mocked(getProfileAttributes).mockResolvedValueOnce([one] as never));
  const site = (json: unknown) =>
    vi.mocked(getFileHeader).mockResolvedValue({
      fileId: 'site-1',
      fileMetadata: {
        payloads: [],
        appData: { fileType: 7310, content: { name: 'A', site: json } },
      },
    } as never);
  const patched = async (call = 0) => {
    const [, , instructions, metadata, payloads, , deleted] = vi.mocked(patchFile).mock.calls[call];
    const json = metadata.appData.content ?? (await textOf(payloads![0]));
    return { instructions, metadata, payloads, deleted, attribute: JSON.parse(json) };
  };

  it('copies the site into the settings, and keeps everything else', async () => {
    themes(theme());
    site(small);
    await activateSite(client, 'site-1');
    const { attribute, metadata, instructions, payloads, deleted } = await patched();
    expect(attribute).toEqual({
      ...theme().fileMetadata.appData.content,
      data: { ...data, site: small, siteId: 'site-1' },
    });
    expect(metadata).toMatchObject({
      isEncrypted: false,
      accessControlList: { requiredSecurityGroup: 'anonymous' },
      appData: { uniqueId: 'theme', tags: ['a', 'b'], groupId: 'g', previewThumbnail: picture },
    });
    expect(instructions).toMatchObject({ file: { fileId: 'theme-file' }, versionTag: 'v1' });
    // The pictures' payloads stay
    expect([payloads, deleted]).toEqual([[], []]);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('puts large settings in the payload, once, and takes it away when they are small again', async () => {
    themes(theme(), theme({ site: large, siteId: 'site-1' }, ['dflt_key']));
    site(large);
    await activateSite(client, 'site-1');
    const { metadata, payloads, attribute } = await patched();
    expect(metadata.appData.content).toBeUndefined();
    expect(payloads?.map(({ key }) => key)).toEqual(['dflt_key']);
    expect(attribute.data).toEqual({ ...data, site: large, siteId: 'site-1' });

    await activateClassic(client);
    const classic = await patched(1);
    expect(classic.attribute.data).toEqual(data);
    expect(classic.payloads).toEqual([]);
    expect(classic.deleted).toEqual([{ key: 'dflt_key' }]);
  });

  it('starts again from the settings as they are now when someone changed them meanwhile', async () => {
    themes(theme(), theme({ themeId: '444' }));
    site(small);
    vi.mocked(patchFile).mockImplementationOnce(async (...args) => args[7]?.() as never);
    await activateSite(client, 'site-1');
    expect((await patched(1)).attribute.data).toMatchObject({ themeId: '444', siteId: 'site-1' });
  });

  it.each([undefined, null, 'text', [], {}, { pages: 'none' }, { pages: [] }])(
    'changes nothing for a file whose site is %j',
    async (json) => {
      themes(theme());
      site(json);
      await expect(activateSite(client, 'site-1')).rejects.toThrow();
      expect(patchFile).not.toHaveBeenCalled();
    }
  );

  it('changes nothing without a site, or settings it can read', async () => {
    vi.mocked(getFileHeader).mockResolvedValue(null);
    await expect(activateSite(client, 'gone')).rejects.toThrow();
    for (const none of [[], [{ fileMetadata: { appData: { content: {} } } }]]) {
      vi.mocked(getProfileAttributes).mockResolvedValue(none as never);
      await expect(activateClassic(client)).rejects.toThrow();
    }
    expect(patchFile).not.toHaveBeenCalled();
  });
});
