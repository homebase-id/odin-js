import {
  DEFAULT_PAYLOAD_KEY,
  EmbeddedThumb,
  getFileHeader,
  getPayloadAsJson,
  HomebaseFile,
  MAX_HEADER_CONTENT_BYTES,
  patchFile,
  queryBatch,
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
import { type FreePage, problemsOfDocument, problemsOfFiles, problemsOfPage } from './FreePage';
import { HomePageAttributes, HomePageConfig, HomePageThemeFields } from './HomeTypes';
import {
  deleteForGood,
  formerFiles,
  getPublicIds,
  getSavedFiles,
  isRefused,
  type ListedFile,
  type PageToStore,
  PUBLIC,
  readFileList,
  readPage,
  readStoredPage,
  reuseFiles,
  reuseStoredFiles,
  SAVED,
  store,
  storePage,
  textPayload,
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
const jsonPayload = (json: string) => textPayload(DEFAULT_PAYLOAD_KEY, 'application/json', json);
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

const refuse = (problems: string[]) => {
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
): Promise<BlockSite | null> => {
  const content = file.fileMetadata.appData.content as BlockSite;
  if (!hasDefaultPayload(file)) return content;
  const large = await getPayloadAsJson<Pick<BlockSite, 'site'>>(
    dotYouClient,
    DRIVE,
    file.fileId,
    DEFAULT_PAYLOAD_KEY,
    { header: file, lastModified: file.fileMetadata.updated, throwOnError: true }
  );
  return large && { ...content, site: large.site };
};

export const getOwnSite = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<HomebaseFile<OwnSite> | null> => {
  const file = await getSiteFile(dotYouClient, fileId);
  if (!file) return null;
  const { name, kind } = file.fileMetadata.appData.content;
  if (kind !== PAGE) {
    const site = await readBlocks(dotYouClient, file);
    return site && withContent(file, site);
  }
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
type Saved = { fileId: string; versionTag: string };

const savePage = async (
  dotYouClient: DotYouClient,
  { name, document, files }: PageSite,
  former: HomebaseFile<unknown> | null,
  options?: SaveOptions
): Promise<Saved> => {
  const formerGroupId = former?.fileMetadata.appData.groupId;
  const groupId = formerGroupId ?? getNewId();
  const stored = formerGroupId ? await getSavedFiles(dotYouClient, formerGroupId) : [];
  // One whose list can't be read is replaced all the same: then every file is uploaded
  const list = former && (await readFileList(dotYouClient, former).catch(() => null));
  const before = (list ?? []).filter((one) => stored.some(({ fileId }) => fileId === one.fileId));
  const saved = await storePage(dotYouClient, SAVED, {
    document,
    files: await reuseFiles(files, before),
    groupId,
    content: jsonStringify64({ name, kind: PAGE }),
    previewThumbnail: options?.previewThumbnail,
    // By the version it was read at: another save since has deleted the files that are used again here
    replaces: former
      ? {
          fileId: former.fileId,
          versionTag: options?.versionTag ?? former.fileMetadata.versionTag,
        }
      : undefined,
  });
  // The page is saved whatever comes of it, and the next save tidies too
  await deleteForGood(dotYouClient, formerFiles(stored, saved.files, before)).catch(
    () => undefined
  );
  return { fileId: saved.fileId, versionTag: saved.versionTag };
};

/** Private: only the owner can read it. Replaces the whole of `fileId`, picture included, or adds a site without one. */
export const saveOwnSite = async (
  dotYouClient: DotYouClient,
  site: OwnSite,
  options?: SaveOptions
): Promise<Saved> => {
  if (site.kind === PAGE) refuse(await problemsOfPage(site));
  const former = options?.fileId ? await getSiteFile(dotYouClient, options.fileId) : null;
  if (options?.fileId && !former) throw new Error('The site to replace was not found');
  if (former && former.fileMetadata.appData.content.kind !== site.kind)
    throw new Error(
      'A page can only take the place of a page, and a site of blocks of one of blocks'
    );
  return site.kind === PAGE
    ? savePage(dotYouClient, site, former, options)
    : store(dotYouClient, SAVED, {
        ...toStored(site),
        fileType: SAVED.page,
        previewThumbnail: options?.previewThumbnail,
        replaces: options,
      });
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

type LivePage = { fileId: string; groupId?: string; files: ListedFile[] | null };
/** The page that the settings name, if any; its list is null when it isn't `published`. Throws when it can't be read. */
const readLivePage = async (
  dotYouClient: DotYouClient,
  settings: HomepageSettings | undefined,
  published: string[]
): Promise<LivePage | null> => {
  const fileId = publicPageOf(settings?.site);
  if (!fileId) return null;
  const page = published.includes(fileId) && (await getFileHeader(dotYouClient, DRIVE, fileId));
  if (!page) return { fileId, files: null };
  const files = await readFileList(dotYouClient, page);
  if (!files) throw new Error('The list of files of the homepage can’t be read');
  return { fileId, groupId: page.fileMetadata.appData.groupId, files };
};

const withActive = (data: HomepageSettings, site?: unknown, siteId?: string): HomepageSettings => ({
  ...data,
  [HomePageThemeFields.Site]: site,
  [HomePageThemeFields.SiteId]: siteId,
});

/** What is public now, and what of it the settings name: the page, and the files in its list that are there */
const readHomepage = async (dotYouClient: DotYouClient) => {
  // In this order: what the settings name after they were read isn't among these
  const published = await getPublicIds(dotYouClient);
  const settings = await getHomepageSettings(dotYouClient);
  const live = await readLivePage(dotYouClient, settings, published);
  const files = live?.files?.filter(({ fileId }) => published.includes(fileId)) ?? [];
  const isMissing = !!live && files.length !== live.files?.length;
  return { published, settings, live: live && { ...live, files }, isMissing };
};
type Homepage = Awaited<ReturnType<typeof readHomepage>>;

type SiteToActivate = ({ kind: typeof PAGE } & PageToStore) | BlockSite;

/** The site to activate, when it can be. Of a page's files, those that are public already aren't read. */
const readSite = async (
  dotYouClient: DotYouClient,
  siteId: string,
  homepage?: Homepage
): Promise<SiteToActivate> => {
  const notFound = () => new Error('The site to activate was not found');
  const file = await getSiteFile(dotYouClient, siteId);
  if (!file) throw notFound();
  const { content, groupId } = file.fileMetadata.appData;
  if (content.kind !== PAGE) {
    const site = await readBlocks(dotYouClient, file);
    if (!site) throw notFound();
    // It would take the homepage down
    if (!hasPages(site.site)) throw new Error('The site to activate has no pages');
    return site;
  }

  const [page, { live }] = await Promise.all([
    readStoredPage(dotYouClient, file),
    // Only to use files again: without it, all are uploaded
    homepage ?? readHomepage(dotYouClient).catch(() => ({ live: null })),
  ]);
  if (!page) throw notFound();
  const { document } = page;
  const known = live?.groupId === groupId ? (live?.files ?? []) : [];
  refuse(
    problemsOfDocument(
      document,
      page.files.map(({ name }) => name)
    )
  );
  const files = await reuseStoredFiles(dotYouClient, page.files, known);
  if (!files)
    throw new Error(
      'A file of the page is gone. Try again, and if that doesn’t help, save it as a new site'
    );
  refuse(
    await problemsOfFiles(
      files.flatMap(({ name, content }) => (content ? [{ name, content }] : []))
    )
  );
  return { kind: PAGE, document, files, groupId };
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
/** Makes what is public agree with the settings, and returns those; SITES-STORED.md has why it goes on until it does */
const tidy = async (dotYouClient: DotYouClient): Promise<HomepageSettings | undefined> => {
  let error: unknown = new Error('The homepage keeps changing');
  let remade = 0;
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const now = await readHomepage(dotYouClient).catch((e) => void (error = e));
    if (!now) continue;
    const { published, settings, live, isMissing } = now;
    const used = [live?.fileId, ...(live?.files ?? []).map(({ fileId }) => fileId)];
    const former = published.filter((fileId) => !used.includes(fileId));
    // Someone else can have deleted one just before: the next turn sees
    await deleteForGood(dotYouClient, former).catch((e) => (error = e));
    if (!isMissing && !former.length) return settings;
    if (!isMissing) continue;

    const siteId = settings?.siteId;
    const isLast = !siteId || remade++ === MAX_REMADE;
    // A page that misses a picture is better than none
    if (isLast && live && published.includes(live.fileId)) break;
    const site = isLast
      ? undefined
      : await readSite(dotYouClient, siteId, now)
          .then((own) => toActive(dotYouClient, own))
          .catch((e) => void (error = e));
    // Whatever comes of it, the next turn sees; a save that arrives late is too late by then, or is what it finds
    if (site || isLast)
      await changeTheme(dotYouClient, (data) =>
        publicPageOf(data.site) === live?.fileId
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
