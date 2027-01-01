import {
  DEFAULT_PAYLOAD_KEY,
  EmbeddedThumb,
  getFileHeader,
  getPayloadAsJson,
  HomebaseFile,
  MAX_HEADER_CONTENT_BYTES,
  patchFile,
  PayloadFile,
  queryBatch,
  SecurityGroupType,
  uploadFile,
} from '../../core/core';
import { DotYouClient } from '../../core/DotYouClient';
import {
  getNewId,
  jsonStringify64,
  stringToUint8Array,
  tryJsonParse,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { Attribute, AttributeConfig, getProfileAttributes } from '../../profile/profile';
import { type FreePage, type FreePageFile, problemsOfPage } from './FreePage';
import { HomePageAttributes, HomePageConfig, HomePageThemeFields } from './HomeTypes';
import {
  deletePageFiles,
  type FileToStore,
  findSame,
  getPublicFiles,
  isRefused,
  type ListedFile,
  PUBLIC,
  readFileList,
  readFiles,
  readPage,
  readStoredPage,
  reuseFiles,
  SAVED,
  storePage,
  tidySavedFiles,
} from './PageStore';

const DRIVE = HomePageConfig.HomepageTargetDrive;

/** What a list of sites needs, always in the header; the picture is the file's `previewThumbnail` */
export type SiteInfo = {
  name: string;
  /** The id of the template it came from */
  template?: string;
  /** A free page (HTML); without it, a site made of blocks (JSON) */
  kind?: typeof PAGE;
};
/** `site` is the site as JSON, as the website's FORMAT.md describes it */
export type BlockSite = { name: string; template?: string; kind?: undefined; site: unknown };
/** The website's FREE-PAGE.md says what a page can have */
export type PageSite = { name: string; kind: typeof PAGE } & FreePage;
export type OwnSite = BlockSite | PageSite;

const PAGE = 'page';

const hasPages = (site: unknown) => {
  const pages = (site as { pages?: unknown } | null | undefined)?.pages;
  return Array.isArray(pages) && pages.length > 0;
};
const fitsHeader = (json: string) =>
  uint8ArrayToBase64(stringToUint8Array(json)).length < MAX_HEADER_CONTENT_BYTES;
const jsonPayload = (json: string): PayloadFile => ({
  key: DEFAULT_PAYLOAD_KEY,
  payload: new Blob([stringToUint8Array(json)], { type: 'application/json' }),
});
const hasDefaultPayload = ({ fileMetadata }: HomebaseFile<unknown>) =>
  !!fileMetadata.payloads?.some((payload) => payload.key === DEFAULT_PAYLOAD_KEY);

const withContent = <T>(file: HomebaseFile<unknown>, content: T): HomebaseFile<T> => ({
  ...file,
  fileMetadata: {
    ...file.fileMetadata,
    appData: { ...file.fileMetadata.appData, content },
  },
});

/** The page visitors see while it is the active site */
export const getPublicPage = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<FreePage | null> => {
  const file = await getFileHeader(dotYouClient, DRIVE, fileId);
  return file?.fileMetadata.appData.fileType === HomePageConfig.PublicPageFileType
    ? readPage(dotYouClient, file)
    : null;
};

const checkPage = async (page: Parameters<typeof problemsOfPage>[0]) => {
  const problems = await problemsOfPage(page);
  if (problems.length) throw new Error(problems.join('\n'));
};

/** The owner's sites, the newest first, from their headers alone */
export const getOwnSites = async (
  dotYouClient: DotYouClient
): Promise<HomebaseFile<SiteInfo>[]> => {
  const { searchResults } = await queryBatch(
    dotYouClient,
    { targetDrive: DRIVE, fileType: [HomePageConfig.SiteFileType] },
    { maxRecords: 1000, includeMetadataHeader: true },
    { decrypt: true }
  );
  return searchResults.map((file) => {
    const { name, template, kind } = tryJsonParse<SiteInfo>(file.fileMetadata.appData.content);
    return withContent(file, { name, template, kind });
  });
};

const getSiteFile = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<HomebaseFile<OwnSite> | null> => {
  const file = await getFileHeader<OwnSite>(dotYouClient, DRIVE, fileId);
  return file?.fileMetadata.appData.fileType === HomePageConfig.SiteFileType ? file : null;
};

const readBlocks = async (
  dotYouClient: DotYouClient,
  file: HomebaseFile<OwnSite>
): Promise<HomebaseFile<BlockSite> | null> => {
  const content = file.fileMetadata.appData.content as BlockSite;
  if (!hasDefaultPayload(file)) return withContent(file, content);
  const large = await getPayloadAsJson<Pick<BlockSite, 'site'>>(
    dotYouClient,
    DRIVE,
    file.fileId,
    DEFAULT_PAYLOAD_KEY,
    { header: file, lastModified: file.fileMetadata.updated, throwOnError: true }
  );
  return large && withContent(file, { ...content, site: large.site });
};

export const getOwnSite = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<HomebaseFile<OwnSite> | null> => {
  const file = await getSiteFile(dotYouClient, fileId);
  if (!file) return null;
  const { name, kind } = file.fileMetadata.appData.content;
  if (kind !== PAGE) return readBlocks(dotYouClient, file);
  const page = await readPage(dotYouClient, file);
  return page && withContent(file, { name, kind, ...page });
};

const toStored = ({ name, template, site }: BlockSite) => {
  const whole = jsonStringify64({ name, template, site });
  if (fitsHeader(whole)) return { content: whole, payloads: [] };
  return {
    content: jsonStringify64({ name, template }),
    payloads: [jsonPayload(jsonStringify64({ site }))],
  };
};

type SaveOptions = { fileId?: string; versionTag?: string; previewThumbnail?: EmbeddedThumb };

const saveBlocks = async (
  dotYouClient: DotYouClient,
  site: BlockSite,
  options?: SaveOptions
): Promise<{ fileId: string; versionTag: string }> => {
  const { content, payloads } = toStored(site);
  const result = await uploadFile(
    dotYouClient,
    { storageOptions: { drive: DRIVE, overwriteFileId: options?.fileId } },
    {
      versionTag: options?.versionTag,
      allowDistribution: false,
      isEncrypted: true,
      accessControlList: { requiredSecurityGroup: SecurityGroupType.Owner },
      appData: {
        fileType: HomePageConfig.SiteFileType,
        content,
        previewThumbnail: options?.previewThumbnail,
      },
    },
    payloads,
    undefined,
    true
  );
  if (!result) throw new Error('The site was not saved');
  return { fileId: result.file.fileId, versionTag: result.newVersionTag };
};

const savePage = async (
  dotYouClient: DotYouClient,
  { name, document, files }: PageSite,
  former: HomebaseFile<SiteInfo> | undefined,
  options?: SaveOptions
): Promise<{ fileId: string; versionTag: string }> => {
  const before = (former && (await readFileList(dotYouClient, former))) ?? [];
  const groupId = former?.fileMetadata.appData.groupId ?? getNewId();
  // By the version it was read at: another save since has deleted the files that are used again here
  const replaces = former && {
    fileId: former.fileId,
    versionTag: options?.versionTag ?? former.fileMetadata.versionTag,
  };
  const saved = await storePage(
    dotYouClient,
    SAVED,
    { document, files: await reuseFiles(files, before), groupId },
    {
      content: jsonStringify64({ name, kind: PAGE }),
      previewThumbnail: options?.previewThumbnail,
      replaces,
    }
  );
  // The page is saved whatever comes of it, and the next save tidies too
  if (former)
    await tidySavedFiles(dotYouClient, groupId, saved.files, before).catch(() => undefined);
  return { fileId: saved.fileId, versionTag: saved.versionTag };
};

/** Private: only the owner can read it. Replaces the whole of `fileId`, picture included, or adds a site without one. */
export const saveOwnSite = async (
  dotYouClient: DotYouClient,
  site: OwnSite,
  options?: SaveOptions
): Promise<{ fileId: string; versionTag: string }> => {
  if (site.kind === PAGE) await checkPage(site);
  let former: HomebaseFile<SiteInfo> | undefined;
  if (options?.fileId) {
    const file = await getFileHeader<SiteInfo>(dotYouClient, DRIVE, options.fileId);
    if (file?.fileMetadata.appData.fileType !== HomePageConfig.SiteFileType)
      throw new Error('The site to replace was not found');
    if (file.fileMetadata.appData.content.kind !== site.kind)
      throw new Error(
        'A page can only take the place of a page, and a site of blocks of one of blocks'
      );
    former = file;
  }
  return site.kind === PAGE
    ? savePage(dotYouClient, site, former, options)
    : saveBlocks(dotYouClient, site, options);
};

/** The Theme attribute, or undefined when there is none; throws when there is one that can't be read */
const getTheme = async (
  dotYouClient: DotYouClient
): Promise<HomebaseFile<Attribute> | undefined> => {
  const type = HomePageAttributes.Theme;
  const drive = HomePageConfig.DefaultDriveId;
  const [theme] = await getProfileAttributes(dotYouClient, drive, undefined, [type]);
  if (theme?.fileMetadata.appData.content?.id) return theme;

  const { searchResults } = await queryBatch(
    dotYouClient,
    {
      targetDrive: DRIVE,
      fileType: [AttributeConfig.AttributeFileType],
      tagsMatchAtLeastOne: [type],
    },
    { maxRecords: 1, includeMetadataHeader: false }
  );
  if (theme || searchResults.length) throw new Error('The homepage settings can’t be read');
  return undefined;
};

/** What the Theme attribute says of the homepage; `site` is the active one, which visitors get, and `siteId` its file */
export type HomepageSettings = {
  themeId?: string;
  site?: unknown;
  siteId?: string;
  [field: string]: unknown;
};
/** The homepage's settings as they are now, or undefined when there are none; throws when they can't be read */
export const getHomepageSettings = async (
  dotYouClient: DotYouClient
): Promise<HomepageSettings | undefined> =>
  (await getTheme(dotYouClient))?.fileMetadata.appData.content?.data;

/** The public file of the active site, when that is a free page: the server sends it at `/` itself */
export const publicPageOf = (site: unknown): string | undefined => {
  const { kind, fileId } = (site ?? {}) as { kind?: unknown; fileId?: unknown };
  return kind === PAGE && typeof fileId === 'string' ? fileId : undefined;
};

/** Changes the homepage's settings and nothing else of them: their pictures, access and header stay as they are */
const changeTheme = async (
  dotYouClient: DotYouClient,
  change: (data: HomepageSettings) => HomepageSettings
): Promise<void> => {
  const theme = await getTheme(dotYouClient);
  if (!theme) throw new Error('There are no homepage settings to change');
  const attribute = theme.fileMetadata.appData.content;
  const json = jsonStringify64({ ...attribute, data: change(attribute.data ?? {}) });
  const isSmall = fitsHeader(json);
  const { versionTag, isEncrypted, appData } = theme.fileMetadata;
  await patchFile(
    dotYouClient,
    isEncrypted ? theme.sharedSecretEncryptedKeyHeader : undefined,
    {
      locale: 'local',
      file: { fileId: theme.fileId, targetDrive: DRIVE },
      versionTag,
    },
    {
      versionTag,
      allowDistribution: false,
      isEncrypted,
      accessControlList: theme.serverMetadata?.accessControlList,
      appData: {
        uniqueId: appData.uniqueId,
        tags: appData.tags,
        fileType: appData.fileType,
        dataType: appData.dataType,
        userDate: appData.userDate,
        groupId: appData.groupId,
        archivalStatus: appData.archivalStatus,
        content: isSmall ? json : undefined,
        previewThumbnail: appData.previewThumbnail,
      },
    },
    isSmall ? [] : [jsonPayload(json)],
    undefined,
    isSmall && hasDefaultPayload(theme) ? [{ key: DEFAULT_PAYLOAD_KEY }] : [],
    () => changeTheme(dotYouClient, change)
  );
};

/** The ids of the public page and its files that the settings name, and its list of them; none of it when it has none */
const readLivePage = async (
  dotYouClient: DotYouClient,
  settings: HomepageSettings | undefined
): Promise<{ fileId: string; files: ListedFile[] | null } | undefined> => {
  const fileId = publicPageOf(settings?.site);
  if (!fileId) return undefined;
  const page = await getFileHeader(dotYouClient, DRIVE, fileId);
  return { fileId, files: page && (await readFileList(dotYouClient, page)) };
};

const withActive = (data: HomepageSettings, site?: unknown, siteId?: string): HomepageSettings => ({
  ...data,
  [HomePageThemeFields.Site]: site,
  [HomePageThemeFields.SiteId]: siteId,
});

/** What is public now, and what of it the settings name */
const readHomepage = async (dotYouClient: DotYouClient) => {
  // In this order: what the settings name after they were read isn't among these
  const published = await getPublicFiles(dotYouClient);
  const settings = await getHomepageSettings(dotYouClient);
  return { published, settings, live: await readLivePage(dotYouClient, settings) };
};

type PageToActivate = {
  kind: typeof PAGE;
  document: string;
  files: FileToStore[];
  groupId: string;
};
type SiteToActivate = PageToActivate | BlockSite;

/** The site to activate, when it can be. Of a page's files, those that are public already aren't read. */
const readSite = async (dotYouClient: DotYouClient, siteId: string): Promise<SiteToActivate> => {
  const notFound = () => new Error('The site to activate was not found');
  const file = await getSiteFile(dotYouClient, siteId);
  if (!file) throw notFound();
  if (file.fileMetadata.appData.content.kind !== PAGE) {
    const site = (await readBlocks(dotYouClient, file))?.fileMetadata.appData.content;
    if (!site) throw notFound();
    // It would take the homepage down
    if (!hasPages(site.site)) throw new Error('The site to activate has no pages');
    return site;
  }

  const page = await readStoredPage(dotYouClient, file);
  if (!page) throw notFound();
  const { published, live } = await readHomepage(dotYouClient);
  const known = live?.files?.filter(({ fileId }) => published.includes(fileId)) ?? [];
  const added = page.files.filter((one) => !findSame(one, known));
  const contents = await readFiles(dotYouClient, added);
  if (!contents) throw notFound();
  const files = page.files.map(({ name, type, hash }): FileToStore => {
    const same = findSame({ type, hash }, known);
    if (same) return { name, type, hash, fileId: same.fileId };
    const { content } = contents.find((one) => one.name === name) as FreePageFile;
    return { name, type, hash, content };
  });
  await checkPage({ document: page.document, files });
  const groupId = file.fileMetadata.appData.groupId ?? getNewId();
  return { kind: PAGE, document: page.document, files, groupId };
};

/** What the settings hold of a site; a page gets a public copy for it */
const toActive = async (dotYouClient: DotYouClient, site: SiteToActivate): Promise<unknown> =>
  site.kind === PAGE
    ? { kind: PAGE, fileId: (await storePage(dotYouClient, PUBLIC, site)).fileId }
    : site.site;

/**
 * Changes the settings, or returns why that failed. A save whose answer was lost can still arrive, and name a copy that is
 * deleted by then. So the settings are saved once more as they are: the server refuses a save made for a version before
 * that. Throws when that fails too, and nothing may be deleted.
 */
const trySave = async (
  dotYouClient: DotYouClient,
  change: (data: HomepageSettings) => HomepageSettings
): Promise<unknown> => {
  try {
    await changeTheme(dotYouClient, change);
  } catch (error) {
    if (!isRefused(error))
      await changeTheme(dotYouClient, (data) => data).catch(() => {
        throw error;
      });
    return error;
  }
};

const MAX_REMADE = 3;
const MAX_TURNS = 10;
/**
 * Makes what is public agree with the settings, and returns those: all of it goes but the page they name and the files
 * in its list, and those have to be there. Two sites that are activated at the same moment can delete each other's: then
 * the page is made public again, and after `MAX_REMADE` tries the homepage goes back to the one without a site.
 */
const tidy = async (dotYouClient: DotYouClient): Promise<HomepageSettings | undefined> => {
  let error: unknown = new Error('The homepage keeps changing');
  let remade = 0;
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const now = await readHomepage(dotYouClient).catch((e) => void (error = e));
    if (!now) continue;
    const { published, settings, live } = now;
    const used = live ? [live.fileId, ...(live.files ?? []).map(({ fileId }) => fileId)] : [];
    const former = published.filter((fileId) => !used.includes(fileId));
    // Someone else can have deleted one just before: the next turn sees
    await deletePageFiles(dotYouClient, former).catch((e) => (error = e));
    const isMissing = !!live && (!live.files || used.some((fileId) => !published.includes(fileId)));
    if (!isMissing && !former.length) return settings;
    if (!isMissing) continue;

    const siteId = settings?.siteId;
    const isLast = !siteId || remade++ === MAX_REMADE;
    const site = isLast
      ? undefined
      : await readSite(dotYouClient, siteId)
          .then((own) => toActive(dotYouClient, own))
          .catch(() => undefined);
    // Whatever comes of it, the next turn sees; a save that arrives late is too late by then, or is what it finds
    if (site || isLast)
      await changeTheme(dotYouClient, (data) =>
        publicPageOf(data.site) === live.fileId
          ? withActive(data, site, site ? siteId : undefined)
          : data
      ).catch(() => undefined);
  }
  throw error;
};

const unsure = (error: unknown) =>
  new Error(
    `The homepage may have changed, and a page it had before, or a copy of the new one, may still be public. Try again: that removes it. (${(error as Error).message})`
  );

const activate = async (dotYouClient: DotYouClient, siteId?: string): Promise<void> => {
  const own = siteId ? await readSite(dotYouClient, siteId) : undefined;
  if (!(await getHomepageSettings(dotYouClient)))
    throw new Error('There are no homepage settings to change');

  let site: unknown;
  let error: unknown;
  let settings: HomepageSettings | undefined;
  try {
    try {
      site = own && (await toActive(dotYouClient, own));
    } catch (e) {
      error = e;
    }
    error ??= await trySave(dotYouClient, (data) => withActive(data, site, siteId));
    settings = await tidy(dotYouClient);
  } catch (e) {
    throw unsure(error ?? e);
  }
  // Only the answer can have been lost: the settings tell
  const isSaved =
    settings?.siteId === siteId && jsonStringify64(settings?.site) === jsonStringify64(site);
  if (error && !isSaved) throw isRefused(error) ? error : unsure(error);
  if (siteId && !settings?.siteId)
    throw new Error(
      'The homepage was changed twice at the same moment, and is the one without a site of your own now. Try again.'
    );
};

/** Makes a copy of the site the homepage. Changing the site changes nothing there until it is activated again. */
export const activateSite = (dotYouClient: DotYouClient, fileId: string): Promise<void> =>
  activate(dotYouClient, fileId);

/** Back to the homepage of the theme; the sites stay */
export const activateClassic = (dotYouClient: DotYouClient): Promise<void> =>
  activate(dotYouClient);
