import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiType,
  deleteFile,
  DotYouClient,
  getFileHeader,
  getPayloadAsJson,
  getPayloadBytes,
  patchFile,
  type PayloadFile,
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
  getPublicPage,
  type OwnSite,
  type PageSite,
  publicPageOf,
  saveOwnSite,
} from './SiteManager';

vi.mock('../../core/core', async (original) => ({
  ...(await original<object>()),
  deleteFile: vi.fn(),
  getFileHeader: vi.fn(),
  getPayloadAsJson: vi.fn(),
  getPayloadBytes: vi.fn(),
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
  vi.mocked(queryBatch).mockResolvedValue({ searchResults: [] } as never);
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

  const storedAs = (fileType: number, kind?: string) =>
    vi.mocked(getFileHeader).mockResolvedValue({
      fileMetadata: { appData: { fileType, content: { name: 'A', kind } } },
    } as never);

  it('is replaced in place, unless it changed since', async () => {
    storedAs(7310);
    await saveOwnSite(client, { name: 'A', site: small }, { fileId: 'site-1', versionTag: 'v1' });
    const [, instructions, metadata] = vi.mocked(uploadFile).mock.calls[0];
    expect(instructions.storageOptions?.overwriteFileId).toBe('site-1');
    expect(metadata.versionTag).toBe('v1');
  });

  it('takes the place of nothing but a site of its own kind', async () => {
    const blocks: OwnSite = { name: 'A', site: small };
    const page: OwnSite = { name: 'A', kind: 'page', document: '<p>', files: [] };
    const replace = (site: OwnSite) => saveOwnSite(client, site, { fileId: 'x' });
    vi.mocked(getFileHeader).mockResolvedValue(null);
    await expect(replace(blocks)).rejects.toThrow('not found');
    for (const [fileType, kind] of [[77], [7311], [7311, 'page']] as const) {
      storedAs(fileType, kind);
      await expect(replace(blocks)).rejects.toThrow('not found');
      await expect(replace(page)).rejects.toThrow('not found');
    }
    storedAs(7310, 'page');
    await expect(replace(blocks)).rejects.toThrow('can only take the place');
    storedAs(7310);
    await expect(replace(page)).rejects.toThrow('can only take the place');
    expect(uploadFile).not.toHaveBeenCalled();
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
        file('3', JSON.stringify({ name: 'C', kind: 'page' })),
      ],
    } as never);
    const sites = await getOwnSites(client);
    expect(sites.map(({ fileMetadata }) => fileMetadata.appData)).toEqual([
      { content: { name: 'A', template: 'links' }, previewThumbnail: picture },
      { content: { name: 'B', template: undefined }, previewThumbnail: picture },
      { content: { name: 'C', kind: 'page' }, previewThumbnail: picture },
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
  const themeIs = (one: object) =>
    vi.mocked(getProfileAttributes).mockResolvedValue([one] as never);
  beforeEach(() => {
    vi.mocked(patchFile).mockImplementation(async (_, __, ___, metadata, payloads) => {
      const json = metadata.appData.content ?? (await textOf(payloads![0]));
      themeIs(theme(JSON.parse(json).data));
    });
  });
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
    themeIs(theme());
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
    themeIs(theme());
    site(large);
    await activateSite(client, 'site-1');
    const { metadata, payloads, attribute } = await patched();
    expect(metadata.appData.content).toBeUndefined();
    expect(payloads?.map(({ key }) => key)).toEqual(['dflt_key']);
    expect(attribute.data).toEqual({ ...data, site: large, siteId: 'site-1' });

    themeIs(theme({ site: large, siteId: 'site-1' }, ['dflt_key']));
    await activateClassic(client);
    const classic = await patched(1);
    expect(classic.attribute.data).toEqual(data);
    expect(classic.payloads).toEqual([]);
    expect(classic.deleted).toEqual([{ key: 'dflt_key' }]);
  });

  it('starts again from the settings as they are now when someone changed them meanwhile', async () => {
    themeIs(theme());
    site(small);
    vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
      themeIs(theme({ themeId: '444' }));
      return args[7]?.() as never;
    });
    await activateSite(client, 'site-1');
    expect((await patched(1)).attribute.data).toMatchObject({ themeId: '444', siteId: 'site-1' });
  });

  it.each([undefined, null, 'text', [], {}, { pages: 'none' }, { pages: [] }])(
    'changes nothing for a file whose site is %j',
    async (json) => {
      themeIs(theme());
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

describe('a free page', () => {
  const files = [
    { name: 'images/cow.jpg', content: new Blob(['moo'], { type: 'image/jpeg' }) },
    { name: 'sun.svg', content: new Blob(['<svg/>'], { type: 'image/svg+xml' }) },
  ];
  const html = '<h1>Æble</h1><img src="images/cow.jpg"><style>a{background:url(sun.svg)}</style>';
  const myPage: PageSite = { name: 'My page', kind: 'page', document: html, files };
  const settings = { themeId: '222', headerImageKey: 'headr_key' };
  const MOO = '47dfae9288abf3d5d2252abfb0bd6ac9662637d646e6df9d5d274bc336e27abc';

  // A drive with what is uploaded, changed and deleted, and the order in which it happened
  type Metadata = {
    appData: { fileType?: number; groupId?: string; content?: string };
    [field: string]: unknown;
  };
  let drive: Record<string, { fileMetadata: Metadata; payloads: Record<string, Blob> }>;
  let log: string[];
  let count: number;
  let tags: number;
  let data: Record<string, unknown> | undefined;
  let version: number;
  const ofType = (...types: number[]) =>
    Object.keys(drive).filter((id) => types.includes(drive[id].fileMetadata.appData.fileType!));
  const publicCopies = () => ofType(7311);
  const publicFiles = () => ofType(7313);
  const listOf = async (fileId: string): Promise<Record<string, string>[]> =>
    JSON.parse(await drive[fileId].payloads.page_files.text());
  const idsIn = async (fileId: string) => (await listOf(fileId)).map((file) => file.fileId);
  // Nothing is public but the page the settings name and the files it lists
  const expectTidy = async () => {
    const active = publicPageOf(data?.site);
    expect(publicCopies()).toEqual(active ? [active] : []);
    expect(publicFiles().sort()).toEqual(active ? (await idsIn(active)).sort() : []);
  };
  const add = (fileId: string, metadata: object, payloads: PayloadFile[] = []) => {
    drive[fileId] = {
      payloads: Object.fromEntries(payloads.map((p) => [p.key, p.payload])),
      fileMetadata: {
        created: Date.now(),
        versionTag: `${++tags}`,
        ...metadata,
        payloads: payloads.map(({ key }) => ({ key, lastModified: 1 })),
      } as unknown as Metadata,
    };
  };

  beforeEach(() => {
    drive = {};
    log = [];
    count = 0;
    tags = 0;
    data = settings;
    version = 1;
    vi.mocked(uploadFile).mockImplementation(async (_, instructions, metadata, payloads) => {
      const overwritten = instructions.storageOptions?.overwriteFileId;
      const fileId = overwritten ?? `file-${++count}`;
      const { versionTag, ...rest } = metadata;
      if (overwritten && drive[fileId].fileMetadata.versionTag !== versionTag)
        throw Object.assign(new Error('changed'), { response: { status: 400 } });
      log.push(`upload ${metadata.appData.fileType}`);
      add(fileId, rest, payloads);
      return { file: { fileId }, newVersionTag: `${tags}` } as never;
    });
    vi.mocked(getFileHeader).mockImplementation(async (_, __, fileId) => {
      const metadata = drive[fileId]?.fileMetadata;
      if (!metadata) return null;
      const content = metadata.appData.content && JSON.parse(metadata.appData.content);
      const appData = { ...metadata.appData, content };
      return { fileId, fileMetadata: { ...metadata, appData } } as never;
    });
    vi.mocked(getPayloadBytes).mockImplementation(async (_, __, fileId, key) => {
      const payload = drive[fileId]?.payloads[key];
      return payload && ({ bytes: new Uint8Array(await payload.arrayBuffer()) } as never);
    });
    vi.mocked(getPayloadAsJson).mockImplementation(async (_, __, fileId, key) => {
      const payload = drive[fileId]?.payloads[key];
      return payload ? JSON.parse(await payload.text()) : null;
    });
    vi.mocked(queryBatch).mockImplementation(async (_, params, options) => {
      const { fileType, groupId } = params as { fileType: number[]; groupId?: string[] };
      if (fileType.includes(77)) return { searchResults: data ? [{}] : [] } as never;
      const found = ofType(...fileType)
        .map((fileId) => ({ fileId, ...drive[fileId] }))
        .filter((file) => !groupId || groupId.includes(file.fileMetadata.appData.groupId!));
      const start = Number(options?.cursorState ?? 0);
      const end = start + (options?.maxRecords ?? 10);
      // The server counts a file that the caller may not see, and then leaves it out
      const searchResults = found.slice(start, end).filter(({ fileId }) => fileId !== 'hidden');
      return { searchResults, cursorState: `${end}`, hasMoreRows: end < found.length } as never;
    });
    vi.mocked(deleteFile).mockImplementation(async (_, __, fileId) => {
      log.push(`delete ${fileId}`);
      delete drive[fileId];
      return true;
    });
    vi.mocked(getProfileAttributes).mockImplementation(async () => {
      const appData = { content: { id: 'theme', data } };
      const fileMetadata = { payloads: [], appData, versionTag: `${version}` };
      return (data ? [{ fileId: 'theme', fileMetadata }] : []) as never;
    });
    vi.mocked(patchFile).mockImplementation(async (...[, , , metadata, , , , onConflict]) => {
      if (metadata.versionTag !== `${version}`) return onConflict?.();
      version++;
      log.push('settings');
      data = JSON.parse(metadata.appData.content as string).data;
    });
  });

  const save = async (name = 'My page') => (await saveOwnSite(client, { ...myPage, name })).fileId;
  const activate = async (name?: string) => {
    const siteId = await save(name);
    await activateSite(client, siteId);
    return siteId;
  };

  it('is saved as the server reads it: each file by itself, and the page with a list of them', async () => {
    const siteId = await save();
    const calls = vi.mocked(uploadFile).mock.calls;
    expect(log).toEqual(['upload 7312', 'upload 7312', 'upload 7310']);
    for (const [, , metadata, , , encrypt] of calls) {
      expect(encrypt).toBe(true);
      expect(metadata).toMatchObject({
        isEncrypted: true,
        allowDistribution: false,
        accessControlList: { requiredSecurityGroup: 'owner' },
      });
    }
    const { appData } = drive[siteId].fileMetadata;
    expect(appData.content).toBe('{"name":"My page","kind":"page"}');
    expect(appData.groupId).toMatch(/^[\da-f]{32}$/);

    const { page_htm, page_files } = drive[siteId].payloads;
    expect([page_htm.type, page_files.type]).toEqual(['text/plain', 'application/json']);
    expect(await page_htm.text()).toBe(html);
    const list = await listOf(siteId);
    // sha256sum of "moo"
    expect(list[0]).toEqual({
      name: 'images/cow.jpg',
      fileId: list[0].fileId,
      type: 'image/jpeg',
      hash: MOO,
    });
    expect(list.map(({ name, type }) => [name, type])).toEqual(
      files.map(({ name, content }) => [name, content.type])
    );
    for (const { fileId, type } of list) {
      expect(drive[fileId].fileMetadata.appData.groupId).toBe(appData.groupId);
      expect(Object.keys(drive[fileId].payloads)).toEqual(['dflt_key']);
      expect(drive[fileId].payloads.dflt_key.type).toBe(type);
    }
  });

  it('is read back the same, and not at all when a part is gone', async () => {
    const fileId = await save();
    const site = (await getOwnSite(client, fileId))?.fileMetadata.appData.content as PageSite;
    expect(site).toMatchObject({ name: 'My page', kind: 'page', document: html });
    expect(site.files.map(({ name, content }) => [name, content.type])).toEqual(
      files.map(({ name, content }) => [name, content.type])
    );
    expect(await site.files[0].content.text()).toBe('moo');

    log = [];
    const { payloads } = drive[fileId];
    for (const gone of ['page_htm', 'page_files']) {
      drive[fileId].payloads = { ...payloads, [gone]: undefined as never };
      expect(await getOwnSite(client, fileId)).toBeNull();
      await expect(activateSite(client, fileId)).rejects.toThrow('not found');
    }
    drive[fileId].payloads = payloads;
    delete drive[(await idsIn(fileId))[1]];
    expect(await getOwnSite(client, fileId)).toBeNull();
    await expect(activateSite(client, fileId)).rejects.toThrow('save it as a new site');
    const works = vi.mocked(getPayloadBytes).getMockImplementation()!;
    vi.mocked(getPayloadBytes).mockImplementation(async (...args) => {
      if (args[3] === 'dflt_key') throw { response: { status: 410 } };
      return works(...args);
    });
    await expect(activateSite(client, fileId)).rejects.toThrow('save it as a new site');
    expect(log).toEqual([]);
  });

  describe('that is saved again', () => {
    const calf = { name: 'images/cow.jpg', content: new Blob(['mø'], { type: 'image/jpeg' }) };
    const replace = (fileId: string, more: Partial<PageSite>, versionTag?: string) =>
      saveOwnSite(client, { ...myPage, ...more }, { fileId, versionTag });

    it('uploads the files that changed only, and deletes those it has no more', async () => {
      const siteId = await save();
      const [cow, sun] = await idsIn(siteId);
      const { groupId } = drive[siteId].fileMetadata.appData;
      log = [];
      await replace(siteId, { document: `${html}<p>More</p>` });
      expect(log).toEqual(['upload 7310']);
      expect(await idsIn(siteId)).toEqual([cow, sun]);

      log = [];
      await replace(siteId, { files: [calf, files[1]] });
      expect(log).toEqual(['upload 7312', 'upload 7310', `delete ${cow}`]);
      expect((await idsIn(siteId))[1]).toBe(sun);
      expect(ofType(7312).sort()).toEqual((await idsIn(siteId)).sort());
      expect(drive[siteId].fileMetadata.appData.groupId).toBe(groupId);
    });

    it('takes the same content as another type for another file', async () => {
      const siteId = await save();
      log = [];
      const content = new Blob(['moo'], { type: 'image/png' });
      await replace(siteId, { files: [{ name: 'images/cow.jpg', content }, files[1]] });
      expect(log.filter((step) => step === 'upload 7312')).toHaveLength(1);
    });

    it('gets a file back that went away', async () => {
      const siteId = await save();
      const [cow] = await idsIn(siteId);
      delete drive[cow];
      expect(await getOwnSite(client, siteId)).toBeNull();
      await replace(siteId, {});
      expect(await getOwnSite(client, siteId)).not.toBeNull();
    });

    it('can take the place of one whose list can’t be read', async () => {
      const siteId = await save();
      vi.mocked(getPayloadAsJson).mockRejectedValueOnce(new Error('corrupt'));
      await replace(siteId, {});
      expect(await getOwnSite(client, siteId)).not.toBeNull();
    });

    it('leaves the files of other pages alone', async () => {
      const [siteId, other] = [await save(), await save('Another')];
      await replace(siteId, { document: '<p>', files: [] });
      expect(ofType(7312).sort()).toEqual((await idsIn(other)).sort());
    });

    it('is not saved over one that someone saved since, and leaves nothing behind', async () => {
      const siteId = await save();
      const before = ofType(7312);
      const works = vi.mocked(uploadFile).getMockImplementation()!;
      vi.mocked(uploadFile).mockImplementationOnce(async (...args) => {
        drive[siteId].fileMetadata.versionTag = 'theirs';
        return works(...args);
      });
      await expect(replace(siteId, { files: [calf, files[1]] })).rejects.toThrow('changed');
      expect(ofType(7312)).toEqual(before);
      await expect(replace(siteId, {}, 'older')).rejects.toThrow('changed');
      expect(await idsIn(siteId)).toEqual(before);
    });

    it('leaves nothing behind when a file can’t be uploaded', async () => {
      vi.mocked(uploadFile).mockImplementationOnce(async () => {
        throw new Error('offline');
      });
      await expect(save()).rejects.toThrow('offline');
      expect(drive).toEqual({});
    });

    it('keeps the files when the page may be saved after all', async () => {
      const siteId = await save();
      const works = vi.mocked(uploadFile).getMockImplementation()!;
      vi.mocked(uploadFile).mockImplementation(async (...args) => {
        const saved = await works(...args);
        if (args[2].appData.fileType === 7310) throw new Error('timeout');
        return saved;
      });
      await expect(replace(siteId, { files: [calf, files[1]] })).rejects.toThrow('timeout');
      vi.mocked(uploadFile).mockImplementation(works);
      const site = (await getOwnSite(client, siteId))?.fileMetadata.appData.content as PageSite;
      expect(await site.files[0].content.text()).toBe('mø');
    });

    it('deletes what a save left behind a day ago, not what one underway may have uploaded', async () => {
      const siteId = await save();
      const { groupId } = drive[siteId].fileMetadata.appData;
      const left = (created: number) => ({ created, appData: { fileType: 7312, groupId } });
      add('old', left(Date.now() - 25 * 60 * 60 * 1000));
      add('new', left(Date.now() - 23 * 60 * 60 * 1000));
      await replace(siteId, {});
      expect(ofType(7312)).toContain('new');
      expect(ofType(7312)).not.toContain('old');
    });

    it('is saved though what it had before can’t be deleted', async () => {
      const siteId = await save();
      vi.mocked(deleteFile).mockRejectedValueOnce(new Error('offline'));
      await replace(siteId, { files: [calf, files[1]] });
      expect(await idsIn(siteId)).toHaveLength(2);
    });
  });

  it('can have many more files than one file has payloads', async () => {
    const many = Array.from({ length: 200 }, (_, index) => ({
      name: `${index}.jpg`,
      content: new Blob([`${index}`], { type: 'image/jpeg' }),
    }));
    const document = many.map(({ name }) => `<img src="${name}">`).join('');
    const page: PageSite = { name: 'Many', kind: 'page', document, files: many };
    const { fileId } = await saveOwnSite(client, page);
    await activateSite(client, fileId);
    expect(publicFiles()).toHaveLength(200);
    await expectTidy();
    const list = await listOf(publicCopies()[0]);
    expect(list.map(({ name }) => name)).toEqual(many.map(({ name }) => name));
    expect(await drive[list[150].fileId].payloads.dflt_key.text()).toBe('150');
  });

  it('says why when it can’t be read, which isn’t that it is gone', async () => {
    const fileId = await save();
    vi.mocked(getPayloadBytes).mockImplementation(async (_, __, ___, ____, options) => {
      if (options?.throwOnError) throw new Error('offline');
      return null;
    });
    await expect(getOwnSite(client, fileId)).rejects.toThrow('offline');
    await expect(activateSite(client, fileId)).rejects.toThrow('offline');
  });

  it('is not sent when something is wrong with it', async () => {
    await expect(saveOwnSite(client, { ...myPage, files: files.slice(1) })).rejects.toThrow(
      "The document uses images/cow.jpg, which isn't among its files"
    );
    expect(log).toEqual([]);
  });

  it('gets a public copy, then the settings, and only then loses the former copy', async () => {
    const first = await activate();
    const [copy] = publicCopies();
    expect(drive[copy].fileMetadata).toMatchObject({
      isEncrypted: false,
      allowDistribution: false,
      accessControlList: { requiredSecurityGroup: 'anonymous' },
    });
    const [siteGroup, copyGroup] = [first, copy].map(
      (id) => drive[id].fileMetadata.appData.groupId
    );
    expect(copyGroup).toBe(siteGroup);
    for (const fileId of publicFiles())
      expect(drive[fileId].fileMetadata).toMatchObject({
        isEncrypted: false,
        allowDistribution: false,
        accessControlList: { requiredSecurityGroup: 'anonymous' },
        appData: { groupId: siteGroup },
      });
    vi.mocked(uploadFile)
      .mock.calls.filter(([, , { appData }]) => [7311, 7313].includes(appData.fileType!))
      .forEach((call) => expect(call[5]).toBe(false));
    expect(publicFiles()).toHaveLength(2);
    const shown = await getPublicPage(client, copy);
    expect(shown).toMatchObject({ document: html });
    expect(await shown?.files[0].content.text()).toBe('moo');
    expect(await getPublicPage(client, first)).toBeNull();
    expect(data).toEqual({ ...settings, site: { kind: 'page', fileId: copy }, siteId: first });

    const second = await save('Another');
    log = [];
    await activateSite(client, second);
    // The same pictures, and yet files of its own
    expect(log.slice(0, 4)).toEqual(['upload 7313', 'upload 7313', 'upload 7311', 'settings']);
    for (const fileId of publicFiles())
      expect(drive[fileId].fileMetadata.appData.groupId).toBe(
        drive[second].fileMetadata.appData.groupId
      );
    await expectTidy();
    expect(data).toMatchObject({ siteId: second, site: { fileId: publicCopies()[0] } });
  });

  it('uploads the pictures that changed before the page, and deletes the former ones after', async () => {
    const siteId = await activate();
    const [copy] = publicCopies();
    const [cow, sun] = await idsIn(copy);
    const content = new Blob(['mø'], { type: 'image/jpeg' });
    await saveOwnSite(
      client,
      { ...myPage, files: [{ name: 'images/cow.jpg', content }, files[1]] },
      { fileId: siteId }
    );
    expect(await idsIn(copy)).toEqual([cow, sun]);
    log = [];
    vi.mocked(getPayloadBytes).mockClear();
    await activateSite(client, siteId);
    expect(log.slice(0, 3)).toEqual(['upload 7313', 'upload 7311', 'settings']);
    expect(log.slice(3).sort()).toEqual([`delete ${cow}`, `delete ${copy}`].sort());
    // Nor is the one that is public read again
    expect(
      vi
        .mocked(getPayloadBytes)
        .mock.calls.map(([, , , key]) => key)
        .sort()
    ).toEqual(['dflt_key', 'page_htm']);
    expect((await listOf(publicCopies()[0]))[1].fileId).toBe(sun);
    await expectTidy();
  });

  it('gets a public file back that went away', async () => {
    const siteId = await activate();
    const [lost] = publicFiles();
    delete drive[lost];
    await activateSite(client, siteId);
    expect(publicFiles()).toHaveLength(2);
    await expectTidy();
  });

  it('is made public again when a file of it goes away at the same moment', async () => {
    const siteId = await save();
    const saved = vi.mocked(patchFile).getMockImplementation();
    vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
      await saved?.(...args);
      delete drive[publicFiles()[0]];
    });
    await activateSite(client, siteId);
    expect(data?.siteId).toBe(siteId);
    expect(publicFiles()).toHaveLength(2);
    await expectTidy();
  });

  const breakList = (broken: string) => {
    const works = vi.mocked(getPayloadAsJson).getMockImplementation()!;
    vi.mocked(getPayloadAsJson).mockImplementation(async (...args) => {
      if (args[2] === broken) throw new Error('corrupt');
      return works(...args);
    });
  };
  it.each([
    ['another page', () => save('Another')],
    ['the same page', async () => data?.siteId as string],
  ])('makes way for %s when its list can’t be read', async (_, next) => {
    await activate();
    breakList(publicCopies()[0]);
    const siteId = await next();
    await activateSite(client, siteId);
    expect(data?.siteId).toBe(siteId);
    await expectTidy();
  });

  it.each([
    ['fails to be read', () => breakList(publicCopies()[0])],
    ['is damaged', () => (drive[publicCopies()[0]].payloads.page_files = new Blob(['{}']))],
  ])('stays up with all its files when another is refused and its list %s', async (_, happens) => {
    await activate();
    const [page, pictures, before] = [publicCopies(), publicFiles(), data];
    const other = await save('Another');
    happens();
    vi.mocked(uploadFile).mockRejectedValue(new Error('storage'));
    await expect(activateSite(client, other)).rejects.toThrow('storage');
    expect([publicCopies(), publicFiles(), data]).toEqual([page, pictures, before]);
  });

  it('is made again when it was deleted, also when its header is left', async () => {
    const siteId = await activate();
    const [page] = publicCopies();
    drive[page].fileMetadata.appData.fileType = 0;
    drive[page].payloads = {};
    const other = await save('Another');
    vi.mocked(uploadFile).mockRejectedValueOnce(new Error('refused'));
    await expect(activateSite(client, other)).rejects.toThrow('refused');
    expect(data?.siteId).toBe(siteId);
    await expectTidy();
  });

  it('stays up without a picture that is gone and can’t be made again', async () => {
    await activate();
    const [page] = publicCopies();
    const before = data;
    const other = await save('Another');
    delete drive[publicFiles()[0]];
    vi.mocked(uploadFile).mockRejectedValue(new Error('storage'));
    await expect(activateSite(client, other)).rejects.toThrow('storage');
    expect(publicCopies()).toEqual([page]);
    expect(publicFiles()).toHaveLength(1);
    expect(data).toBe(before);
  });

  it('leaves one file public at the most when that can’t be deleted', async () => {
    const many = Array.from({ length: 50 }, (_, index) => ({
      name: `${index}.jpg`,
      content: new Blob([`${index}`], { type: 'image/jpeg' }),
    }));
    const document = many.map(({ name }) => `<img src="${name}">`).join('');
    const page: PageSite = { name: 'Many', kind: 'page', document, files: many };
    await activateSite(client, (await saveOwnSite(client, page)).fileId);
    const [stays] = publicFiles();
    const works = vi.mocked(deleteFile).getMockImplementation()!;
    vi.mocked(deleteFile).mockImplementation(async (...args) => {
      if (args[2] === stays) throw new Error('offline');
      return works(...args);
    });
    await expect(activateClassic(client)).rejects.toThrow('still be public');
    expect([...publicCopies(), ...publicFiles()]).toEqual([stays]);
  });

  it('finds all that is public, however much there is', async () => {
    for (let index = 0; index < 2500; index++)
      add(index ? `left-${index}` : 'hidden', { appData: { fileType: 7313 } });
    await activate();
    delete drive.hidden;
    expect(publicFiles()).toHaveLength(2);
    await expectTidy();
  });

  it.each([
    ['Classic', () => activateClassic(client)],
    [
      'a template',
      async () => {
        const { fileId } = await saveOwnSite(client, { name: 'T', site: small });
        await activateSite(client, fileId);
      },
    ],
  ])('leaves nothing public behind for %s', async (_, change) => {
    await activate();
    log = [];
    await change();
    await expectTidy();
    expect([...publicCopies(), ...publicFiles()]).toEqual([]);
    expect(log.indexOf('settings')).toBeLessThan(
      log.findIndex((step) => step.startsWith('delete'))
    );
    expect((data?.site as { kind?: string } | undefined)?.kind).toBeUndefined();
  });

  it('changes nothing when the copy can’t be uploaded', async () => {
    const siteId = await save();
    vi.mocked(uploadFile).mockRejectedValueOnce(new Error('offline'));
    await expect(activateSite(client, siteId)).rejects.toThrow('offline');
    expect(data).toBe(settings);
    expect(patchFile).not.toHaveBeenCalled();
  });

  it('takes the copy away again when the settings can’t be saved', async () => {
    const before = await activate();
    const [copy] = publicCopies();
    const siteId = await save('Another');
    vi.mocked(patchFile).mockRejectedValueOnce(new Error('refused'));
    await expect(activateSite(client, siteId)).rejects.toThrow('refused');
    expect(publicCopies()).toEqual([copy]);
    expect(data?.siteId).toBe(before);
  });

  const loseAnswer = () =>
    vi.mocked(patchFile).mockImplementationOnce(async (_, __, ___, metadata) => {
      data = JSON.parse(metadata.appData.content as string).data;
      throw new Error('timeout');
    });
  it.each([
    ['a page', () => save('Another'), 1],
    ['a template', async () => (await saveOwnSite(client, { name: 'T', site: small })).fileId, 0],
    ['Classic', async () => undefined, 0],
  ])('goes on for %s when only the answer was lost', async (_, saveNext, copies) => {
    await activate();
    const next = await saveNext();
    loseAnswer();
    await (next ? activateSite(client, next) : activateClassic(client));
    expect(data?.siteId).toBe(next);
    expect(publicCopies()).toHaveLength(copies);
    if (copies) expect(data?.site).toEqual({ kind: 'page', fileId: publicCopies()[0] });
  });

  describe('and an answer that was lost', () => {
    const works = <T extends (...args: never[]) => unknown>(step: T) =>
      vi.mocked(step).getMockImplementation() as T;
    // The save arrives when all is done: `land` is what the server does with it then
    const saveLate = () => {
      const saved = works(patchFile);
      let land = async () => {};
      vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
        // A save that is too late has nobody to start again for it
        land = async () => void (await saved(...(args.slice(0, 7) as Parameters<typeof saved>)));
        throw new Error('timeout');
      });
      return () => land();
    };

    it.each([
      ['a page', true],
      ['Classic', false],
    ])('changes nothing when the save for %s arrives in the end', async (_, isPage) => {
      const before = await activate();
      const [copy] = publicCopies();
      const next = isPage ? await save('Another') : undefined;
      const land = saveLate();
      await expect(next ? activateSite(client, next) : activateClassic(client)).rejects.toThrow(
        /may have changed.*still be public.*timeout/
      );
      await land();
      expect(data).toMatchObject({ siteId: before, site: { fileId: copy } });
      expect(publicCopies()).toEqual([copy]);
    });

    it('deletes nothing while the save can still arrive', async () => {
      await activate();
      const next = await save('Another');
      const saved = works(patchFile);
      vi.mocked(patchFile).mockRejectedValue(new Error('timeout'));
      await expect(activateSite(client, next)).rejects.toThrow('still be public');
      expect(publicCopies()).toHaveLength(2);
      vi.mocked(patchFile).mockImplementation(saved);
    });

    it('says that a copy can still arrive, unless it was refused', async () => {
      const siteId = await save();
      vi.mocked(uploadFile).mockRejectedValueOnce(new Error('timeout'));
      await expect(activateSite(client, siteId)).rejects.toThrow(/copy.*still be public.*timeout/);
      const refused = Object.assign(new Error('no'), { response: { status: 403 } });
      for (const step of [uploadFile, patchFile]) {
        vi.mocked(step).mockRejectedValueOnce(refused);
        await expect(activateSite(client, siteId)).rejects.toBe(refused);
      }
      expect(publicCopies()).toEqual([]);
    });
  });

  it('goes on when the homepage can’t be read for a moment', async () => {
    await activate();
    const saved = vi.mocked(patchFile).getMockImplementation();
    vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
      await saved?.(...args);
      vi.mocked(queryBatch).mockRejectedValueOnce(new Error('offline'));
      vi.mocked(getProfileAttributes).mockRejectedValueOnce(new Error('offline'));
    });
    await activateClassic(client);
    expect(publicCopies()).toEqual([]);
  });

  it('keeps the copy when it can’t tell whether the settings were saved', async () => {
    const siteId = await save();
    vi.mocked(patchFile).mockImplementationOnce(async () => {
      vi.mocked(getProfileAttributes).mockRejectedValueOnce(new Error('offline'));
      throw new Error('timeout');
    });
    await expect(activateSite(client, siteId)).rejects.toThrow('timeout');
    expect(publicCopies()).toHaveLength(1);
    // What is left goes with the next site
    await activateClassic(client);
    expect(publicCopies()).toEqual([]);
  });

  it.each([
    ['deleted', deleteFile],
    ['listed', queryBatch],
  ])('says so when the former copy can’t be %s', async (_, step) => {
    await activate();
    const works = vi.mocked(step as typeof deleteFile).getMockImplementation()!;
    vi.mocked(step).mockRejectedValue(new Error('offline'));
    await expect(activateClassic(client)).rejects.toThrow(/still be public.*offline/);
    vi.mocked(step as typeof deleteFile).mockImplementation(works);
    // What is left goes with the next one
    await activateClassic(client);
    expect(publicCopies()).toEqual([]);
  });

  it('changes nothing, and leaves nothing public, without settings to name it', async () => {
    const siteId = await save();
    data = undefined;
    await expect(activateSite(client, siteId)).rejects.toThrow('no homepage settings');
    expect([...publicCopies(), ...publicFiles()]).toEqual([]);
  });

  it('keeps the copy when the settings are there and can’t be read', async () => {
    const siteId = await save();
    const read = vi.mocked(getProfileAttributes).getMockImplementation();
    vi.mocked(patchFile).mockImplementationOnce(async () => {
      vi.mocked(getProfileAttributes).mockResolvedValue([]);
      throw new Error('timeout');
    });
    await expect(activateSite(client, siteId)).rejects.toThrow('timeout');
    expect(publicCopies()).toHaveLength(1);
    vi.mocked(getProfileAttributes).mockImplementation(read as never);
  });

  it('takes a copy away that arrived though the answer never came, and no other', async () => {
    await activate();
    const active = publicCopies();
    const siteId = await save('Another');
    vi.mocked(uploadFile).mockImplementationOnce(async (_, __, metadata, payloads) => {
      add('lost', metadata, payloads);
      throw new Error('timeout');
    });
    await expect(activateSite(client, siteId)).rejects.toThrow('timeout');
    expect(publicCopies()).toEqual(active);
  });

  it('is there after someone else activated at the same moment, and deleted its copy', async () => {
    const [mine, theirs] = [await save('Mine'), await save('Theirs')];
    const saved = vi.mocked(patchFile).getMockImplementation();
    vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
      await activateSite(client, theirs);
      expect(publicCopies()).toHaveLength(1);
      return saved?.(...args);
    });
    await activateSite(client, mine);
    expect(data).toMatchObject({ siteId: mine, site: { fileId: publicCopies()[0] } });
    expect(publicCopies()).toHaveLength(1);
  });

  describe('whose copy someone else deleted at the same moment', () => {
    // It is gone as soon as the settings name it; `next` is what happens before they are saved again
    const deleteOnce = (next = () => {}) => {
      const saved = vi.mocked(patchFile).getMockImplementation();
      vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
        await saved?.(...args);
        publicCopies().forEach((fileId) => delete drive[fileId]);
        vi.mocked(patchFile).mockImplementationOnce(async (...more) => {
          next();
          return saved?.(...more);
        });
      });
    };
    const expectActive = (siteId: string) => {
      expect(data?.siteId).toBe(siteId);
      expect(publicCopies()).toContain((data?.site as { fileId: string }).fileId);
    };

    it('stays active when the new copy can’t be made at once', async () => {
      const siteId = await save();
      deleteOnce(() => {
        throw new Error('offline');
      });
      await activateSite(client, siteId);
      expectActive(siteId);
      expect(publicCopies()).toHaveLength(1);
    });

    it('stays active when another copy can’t be deleted after that', async () => {
      const siteId = await save();
      deleteOnce(() => {
        add('late', { appData: { fileType: 7311 } });
        vi.mocked(deleteFile).mockRejectedValueOnce(new Error('offline'));
      });
      await activateSite(client, siteId);
      expectActive(siteId);
      expect(publicCopies()).toHaveLength(1);
    });

    it('leaves the site alone that someone else activated since', async () => {
      const siteId = await save();
      const theirs = { ...settings, site: small, siteId: 'theirs' };
      deleteOnce();
      const upload = vi.mocked(uploadFile).getMockImplementation()!;
      vi.mocked(uploadFile).mockImplementation(async (...args) => {
        const isCopy = args[2].appData.fileType === 7311;
        if (isCopy && log.includes('upload 7311')) data = theirs;
        return upload(...args);
      });
      await activateSite(client, siteId);
      expect(data).toEqual(theirs);
      await expectTidy();
    });
  });

  it('never loses the copy that someone else activated meanwhile', async () => {
    const siteId = await save();
    vi.mocked(patchFile).mockImplementationOnce(async () => {
      const list = new Blob(['[]'], { type: 'application/json' });
      add('theirs', { appData: { fileType: 7311 } }, [{ key: 'page_files', payload: list }]);
      data = { ...settings, site: { kind: 'page', fileId: 'theirs' }, siteId: 'x' };
    });
    await activateSite(client, siteId);
    expect(publicCopies()).toContain('theirs');
    expect(data).toMatchObject({ siteId: 'x' });
  });

  it('goes back to the homepage without a site when its copy keeps going away', async () => {
    const siteId = await save();
    const saved = vi.mocked(patchFile).getMockImplementation();
    // A turn that is lost to something else is no try
    vi.mocked(patchFile).mockImplementationOnce(async (...args) => {
      await saved?.(...args);
      publicCopies().forEach((fileId) => delete drive[fileId]);
      vi.mocked(queryBatch).mockRejectedValueOnce(new Error('offline'));
    });
    vi.mocked(patchFile).mockImplementation(async (...args) => {
      publicCopies().forEach((fileId) => delete drive[fileId]);
      return saved?.(...args);
    });
    await expect(activateSite(client, siteId)).rejects.toThrow('at the same moment');
    expect(log.filter((step) => step === 'upload 7311')).toHaveLength(1 + 3);
    expect(data).toEqual(settings);
    expect(publicCopies()).toEqual([]);
  });
});

it('tells a free page from any other site in the settings', () => {
  expect(publicPageOf({ kind: 'page', fileId: 'x' })).toBe('x');
  for (const site of [undefined, null, 'page', small, { kind: 'page' }, { fileId: 'x' }])
    expect(publicPageOf(site)).toBeUndefined();
});
