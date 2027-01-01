import { getChannelDefinitions, GetTargetDriveFromChannelId } from './Channel/PostChannelManager';
import {
  BlogConfig,
  PostContent,
  ChannelDefinition,
  PostType,
  postTypeToDataType,
} from './PostTypes';

import {
  CursoredResult,
  deleteFile,
  DotYouClient,
  HomebaseFile,
  FileQueryParams,
  GetBatchQueryResultOptions,
  getFileHeader,
  getContentFromHeaderOrPayload,
  MultiRequestCursoredResult,
  queryBatch,
  queryBatchCollection,
  TargetDrive,
  deleteFilesByGroupId,
  getFileHeaderBytesByUniqueId,
  getFileHeaderByGlobalTransitId,
  DEFAULT_PAYLOAD_KEY,
  getContentFromHeader,
  getPayloadAsJson,
} from '../../core/core';
import { toGuidId } from '../../helpers/DataUtil';

//Gets posts. if type is specified, returns a filtered list of the requested type; otherwise all types are returned
export const getPosts = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  channelId: string,
  type: PostType | undefined,
  includeDrafts: true | 'only' | false,
  cursorState: string | undefined = undefined,
  pageSize = 10
): Promise<CursoredResult<HomebaseFile<T>[]>> => {
  const targetDrive = GetTargetDriveFromChannelId(channelId);
  const params: FileQueryParams = {
    targetDrive: targetDrive,
    dataType: type ? [postTypeToDataType(type)] : undefined,
    fileType:
      includeDrafts === 'only'
        ? [BlogConfig.DraftPostFileType]
        : [
          BlogConfig.PostFileType,
          ...(includeDrafts === true ? [BlogConfig.DraftPostFileType] : []),
        ],
  };

  const ro: GetBatchQueryResultOptions = {
    maxRecords: pageSize,
    cursorState: cursorState,
    includeMetadataHeader: true,
    ordering: 'newestFirst',
    sorting: 'userDate',
  };

  const response = await queryBatch(dotYouClient, params, ro);

  const posts: HomebaseFile<T>[] = (
    await Promise.all(
      response.searchResults.map(
        async (dsr) =>
          await dsrToPostFile(dotYouClient, dsr, targetDrive, response.includeMetadataHeader)
      )
    )
  ).filter((post) => !!post) as HomebaseFile<T>[];

  return { cursorState: response.cursorState, results: posts };
};

//Gets posts across all channels, ordered by date
export const getRecentPosts = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  type: PostType | undefined,
  includeDrafts: true | 'only' | false,
  cursorState: Record<string, string> | undefined = undefined,
  pageSize = 10,
  channels?: HomebaseFile<ChannelDefinition>[],
  includeHiddenChannels = false
): Promise<MultiRequestCursoredResult<HomebaseFile<T>[]>> => {
  const chnls = channels || (await getChannelDefinitions(dotYouClient));
  const allCursors: Record<string, string> = {};

  const queries = chnls
    ?.filter((chnl) => includeHiddenChannels || chnl.fileMetadata.appData.content.showOnHomePage)
    .map((chnl) => {
      const targetDrive = GetTargetDriveFromChannelId(chnl.fileMetadata.appData.uniqueId as string);
      const params: FileQueryParams = {
        targetDrive: targetDrive,
        dataType: type ? [postTypeToDataType(type)] : undefined,
        fileType:
          includeDrafts === 'only'
            ? [BlogConfig.DraftPostFileType]
            : [
              BlogConfig.PostFileType,
              ...(includeDrafts === true ? [BlogConfig.DraftPostFileType] : []),
            ],
      };

      const ro: GetBatchQueryResultOptions = {
        maxRecords: pageSize,
        cursorState: cursorState?.[chnl.fileMetadata.appData.uniqueId as string],
        includeMetadataHeader: true,
        ordering: 'newestFirst',
        sorting: 'userDate',
      };

      return {
        name: chnl.fileMetadata.appData.uniqueId as string,
        queryParams: params,
        resultOptions: ro,
      };
    });

  const response = await queryBatchCollection(dotYouClient, queries);
  const postsPerChannel = await Promise.all(
    response.results.map(async (result) => {
      const targetDrive = GetTargetDriveFromChannelId(result.name);

      const posts: HomebaseFile<T>[] = (
        await Promise.all(
          result.searchResults.map(
            async (dsr) =>
              await dsrToPostFile(dotYouClient, dsr, targetDrive, result.includeMetadataHeader)
          )
        )
      ).filter((post) => !!post) as HomebaseFile<T>[];

      allCursors[result.name] = result.cursorState;
      return { posts, cursorState: result.cursorState };
    })
  );

  const sortedPosts = postsPerChannel
    .flatMap((chnl) => chnl?.posts)
    .sort(
      (a, b) =>
        (b.fileMetadata.appData.userDate || b.fileMetadata.created) -
        (a.fileMetadata.appData.userDate || a.fileMetadata.created)
    );

  return { results: sortedPosts, cursorState: allCursors };
};

export const getPostByFileId = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  channelId: string,
  fileId: string
): Promise<HomebaseFile<T> | null> => {
  const targetDrive = GetTargetDriveFromChannelId(channelId);
  const header = await getFileHeader(dotYouClient, targetDrive, fileId);
  if (header) return await dsrToPostFile(dotYouClient, header, targetDrive, true);
  return null;
};

export const getPostByGlobalTransitId = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  channelId: string,
  globalTransitId: string
): Promise<HomebaseFile<T> | null> => {
  const targetDrive = GetTargetDriveFromChannelId(channelId);
  const header = await getFileHeaderByGlobalTransitId(dotYouClient, targetDrive, globalTransitId);
  if (header) return await dsrToPostFile(dotYouClient, header, targetDrive, true);
  return null;
};

//Gets the content for a given post id
export const getPost = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  channelId: string,
  id: string
): Promise<HomebaseFile<T> | null> => {
  const targetDrive = GetTargetDriveFromChannelId(channelId);
  const params: FileQueryParams = {
    tagsMatchAtLeastOne: [id],
    targetDrive: targetDrive,
    fileType: [BlogConfig.PostFileType, BlogConfig.DraftPostFileType],
  };

  const response = await queryBatch(dotYouClient, params);

  if (response.searchResults.length >= 1) {
    if (response.searchResults.length > 1) {
      console.warn(`Found more than one file with alias [${id}].  Using first entry.`);
    }

    const dsr = response.searchResults[0];
    return await dsrToPostFile<T>(dotYouClient, dsr, targetDrive, response.includeMetadataHeader);
  }

  return null;
};

export const getPostBySlug = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  channelId: string,
  postSlug: string
): Promise<HomebaseFile<T> | null> => {
  const targetDrive = GetTargetDriveFromChannelId(channelId);
  const dsr = await getFileHeaderBytesByUniqueId(dotYouClient, targetDrive, toGuidId(postSlug), {
    decrypt: false,
  });

  if (!dsr) return null;
  return await dsrToPostFile<T>(dotYouClient, dsr, targetDrive, true);
};

export const removePost = async (
  dotYouClient: DotYouClient,
  postFile: HomebaseFile<PostContent>,
  channelId: string
) => {
  const targetDrive = GetTargetDriveFromChannelId(channelId);

  if (postFile.fileMetadata.globalTransitId) {
    // Fetch the first 1000 comments and delete their level 2 replies by groupId;
    const comments = (
      await queryBatch(
        dotYouClient,
        {
          targetDrive: targetDrive,
          groupId: [postFile.fileMetadata.globalTransitId],
          systemFileType: 'Comment',
        },
        {
          maxRecords: 1000,
        }
      )
    ).searchResults;

    await deleteFilesByGroupId(
      dotYouClient,
      targetDrive,
      [
        ...(comments.map((cmnt) => cmnt.fileMetadata.globalTransitId).filter(Boolean) as string[]),
        postFile.fileMetadata.globalTransitId,
      ],
      undefined,
      'Comment'
    );
  }

  return await deleteFile(dotYouClient, targetDrive, postFile.fileId);
};

///

export const dsrToPostFile = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  dsr: HomebaseFile,
  targetDrive: TargetDrive,
  includeMetadataHeader: boolean
): Promise<HomebaseFile<T> | null> => {
  try {
    const postContent = await getPostFileFromHeaderOrPayload<T>(
      dotYouClient,
      targetDrive,
      dsr,
      includeMetadataHeader
    );

    return postContent && toPostFile(dsr, postContent);
  } catch (ex) {
    console.error('[odin-js] failed to get the payload of a dsr', dsr, ex);
    return null;
  }
};

export const toPostFile = <T extends PostContent>(dsr: HomebaseFile, content: T): HomebaseFile<T> => ({
  ...dsr,
  fileMetadata: {
    ...dsr.fileMetadata,
    originalAuthor:
      dsr.fileMetadata.originalAuthor ||
      content.authorOdinId ||
      dsr.fileMetadata.senderOdinId,
    appData: {
      ...dsr.fileMetadata.appData,
      content,
    },
  },
});

/** A post for a list, as its header has it: asks for nothing, so an old one can be without text (isWithoutText) */
export const dsrToListedPostFile = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  dsr: HomebaseFile,
  targetDrive: TargetDrive
): Promise<HomebaseFile<T> | null> => {
  const { payloads, appData, isEncrypted } = dsr.fileMetadata;
  if (isEncrypted && !dsr.sharedSecretEncryptedKeyHeader) return null;

  const content = await getContentFromHeader<T>(dotYouClient, targetDrive, dsr, true).catch(
    () => null
  );
  const isOld = payloads?.some(({ key }) => key === DEFAULT_PAYLOAD_KEY);
  if (!isOld || content?.caption?.trim()) return content && toPostFile(dsr, content);

  const id = content?.id ?? appData.tags?.[0]?.replace(/-/g, '');
  if (!id) return null;
  const media = payloads?.find(({ contentType }) => /^(image|video)\//.test(contentType ?? ''));
  return toPostFile(dsr, {
    primaryMediaFile: media && { fileKey: media.key, fileId: undefined, type: media.contentType },
    type: appData.dataType === BlogConfig.ArticleDataType ? 'Article' : 'Tweet',
    channelId: targetDrive.alias,
    ...content,
    id,
    caption: undefined,
  } as Partial<T> as T);
};

/** Whether this is an old post as a list has it, whose text is only in the post itself. No stored post says undefined. */
export const isWithoutText = (post: PostContent) => 'caption' in post && post.caption === undefined;

// Built on top of getContentFromHeaderOrPayload
// This function fetches the full json payload(if exists) and appends with the existing header content
export const getPostFileFromHeaderOrPayload = async <T extends PostContent>(
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  dsr: HomebaseFile,
  includeMetadataHeader: boolean
): Promise<T | null> => {
  const { fileId, fileMetadata, sharedSecretEncryptedKeyHeader } = dsr;
  if (!fileId || !fileMetadata) {
    throw new Error('[odin-js] getPostFileFromHeaderOrPayload: fileId or fileMetadata is undefined');
  }

  const contentIsComplete =
    fileMetadata.payloads?.filter((payload) => payload.key === DEFAULT_PAYLOAD_KEY).length === 0;
  if (fileMetadata.isEncrypted && !sharedSecretEncryptedKeyHeader) return null;

  const postContent = await getContentFromHeader<T>(
    dotYouClient,
    targetDrive,
    dsr,
    includeMetadataHeader
  );


  if (contentIsComplete) {
    return postContent;
  } else {
    const payloadDescriptor = dsr.fileMetadata.payloads?.find(
      (payload) => payload.key === DEFAULT_PAYLOAD_KEY
    );
    const payload = await getPayloadAsJson<T>(dotYouClient, targetDrive, fileId, DEFAULT_PAYLOAD_KEY, {
      systemFileType: dsr.fileSystemType,
      lastModified: payloadDescriptor?.lastModified,
    });
    if (!payload || !postContent) return null;
    return {
      ...postContent,
      ...payload,
    }
  }
};
