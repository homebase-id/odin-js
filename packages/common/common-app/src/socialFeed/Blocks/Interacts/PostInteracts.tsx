import {
  isWithoutText,
  parseReactionPreview,
  PostContent,
  ReactionContext,
  CommentsReactionSummary,
  EmojiReactionSummary,
} from '@homebase-id/js-lib/public';
import { Fragment, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  t,
  useCanReact,
  useCommentSummary,
  useCommentCount,
  useComments,
  useEmojiSummary,
  HOME_ROOT_PATH,
  CanReactInfo,
  useDotYouClientContext,
} from '../../../..';

import { isSignedOut } from '../../../hooks/auth/isSignedOut';
import { listedCaption } from '../../PostListItem/listedCaption';
import { CommentTeaser, Comment } from './Comments/Comment';
import { CommentComposer } from './Comments/CommentComposer';
import { LikeButton } from './Reactions/LikeButton';

import { ReactionDetailsDialog } from './ReactionDetailsDialog/ReactionDetailsDialog';
import { HomebaseFile, ApiType, DotYouClient } from '@homebase-id/js-lib/core';
import { Bubble, Share, Repost } from '../../../ui/Icons';
import { onDemand } from '../../../ui/onDemand';

const RepostDialog = onDemand(
  async () => (await import('./RepostDialog/RepostDialog')).RepostDialog
);
const ShareDialog = onDemand(async () => (await import('./ShareDialog/ShareDialog')).ShareDialog);

export const PostInteracts = ({
  odinId,
  postFile,

  isAuthenticated,
  isOwner,
  defaultExpanded,
  allowExpand = true,
  showSummary = false,
  excludeComments,
  className,
  login,
  commentsHref,
}: {
  odinId: string;
  postFile: HomebaseFile<PostContent>;

  isAuthenticated?: boolean;
  isOwner?: boolean;
  defaultExpanded?: boolean;
  allowExpand?: boolean;
  showSummary?: boolean;
  /** Leave out the comments toggle, count and list: for a page that shows the comments itself */
  excludeComments?: boolean;
  className?: string;
  login?: () => void;
  /** Link the comment count here instead of showing the comments inline */
  commentsHref?: string;
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [hasIntentToReact, setHasIntentToReact] = useState(false);
  const toggleable = !defaultExpanded && allowExpand;

  const postContent = postFile.fileMetadata.appData.content;

  const postDisabledEmoji =
    postContent.reactAccess !== undefined &&
    (postContent.reactAccess === false || postContent.reactAccess === 'comment');
  const postDisabledComment =
    postContent.reactAccess !== undefined &&
    (postContent.reactAccess === false || postContent.reactAccess === 'emoji');

  const { data: canReact } = useCanReact({
    odinId,
    channelId: postContent.channelId,
    postContent: postContent,
    isEnabled: !!isExpanded || !!hasIntentToReact,
    isAuthenticated: isAuthenticated ?? false,
    isOwner: isOwner ?? false,
  });

  if (!postFile.fileMetadata.globalTransitId || !postFile.fileId) return null;

  const reactionContext: ReactionContext = {
    odinId: odinId,
    channelId: postContent.channelId,
    target: {
      globalTransitId: postFile.fileMetadata.globalTransitId,
      fileId: postFile.fileId,
      isEncrypted: postFile.fileMetadata.isEncrypted || false,
    },
  };

  const permalink = `${new DotYouClient({ hostIdentity: odinId || window.location.hostname, api: ApiType.Guest }).getRoot()}${HOME_ROOT_PATH}posts/${postContent.channelId}/${
    postContent.slug ?? postContent.id
  }`;

  const parsedReactionPreview = useMemo(
    () => parseReactionPreview(postFile.fileMetadata.reactionPreview),
    [postFile.fileMetadata.reactionPreview]
  );

  const isPublic = !postFile.fileMetadata.isEncrypted;

  return (
    <div className={`${className ?? ''}`}>
      <div
        className={`mt-auto flex text-muted-foreground items-center pb-4 text-sm`}
      >
        {!postDisabledEmoji ? (
          <LikeButton
            context={reactionContext}
            onIntentToReact={() => setHasIntentToReact(true)}
            canReact={canReact}
          />
        ) : null}
        <EmojiSummary
          context={reactionContext}
          reactionPreview={parsedReactionPreview.reactions}
          className="ml-2"
        />
        <div
          className="ml-auto flex flex-row items-center gap-2 font-semibold"
          onClick={(e) => e.stopPropagation()}
        >
          {isPublic ? <ShareButton permalink={permalink} title={listedCaption(postContent)} /> : null}
          {isOwner && isPublic && !isWithoutText(postContent) ? <RepostButton postFile={postFile} permalink={permalink} /> : null}
          {excludeComments ? null : commentsHref ? (
            <CommentsLink
              href={commentsHref}
              canComment={!postDisabledComment}
              context={reactionContext}
              reactionPreview={parsedReactionPreview.comments}
            />
          ) : !postDisabledComment ? (
            <button
              className={`inline-flex items-center hover:text-foreground ${
                !toggleable ? 'pointer-events-none' : ''
              }`}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (toggleable) setIsExpanded(!isExpanded);
              }}
            >
              <Bubble className="inline-block h-6 w-6" />
              <span className="sr-only">{t('Toggle comments')}</span>
            </button>
          ) : null}
          {!showSummary && !commentsHref && !excludeComments ? (
            <CommentSummary
              context={reactionContext}
              reactionPreview={parsedReactionPreview.comments}
              onToggle={() => toggleable && setIsExpanded(!isExpanded)}
            />
          ) : null}
        </div>
      </div>
      {excludeComments || commentsHref ? null : isExpanded ? (
        <div
          className="grid cursor-default grid-flow-row gap-2  pb-4"
          onClick={(e) => e.stopPropagation()}
        >
          <hr className="mb-4 border-t-outline-variant" />
          <Suspense fallback={null}>
            <CommentList
              context={reactionContext}
              canReact={canReact}
              login={login}
              preview={defaultExpanded ? parsedReactionPreview.comments : undefined}
            />
          </Suspense>
        </div>
      ) : showSummary ? (
        <CommentTeaserList
          reactionPreview={parsedReactionPreview.comments}
          onExpand={() => setIsExpanded(true)}
        />
      ) : null}
    </div>
  );
};

export const ShareButton = ({ permalink, title }: { permalink: string; title?: string }) => {
  const [showShareDialog, setShowShareDialog] = useState(false);
  // if (!navigator.share) return null;

  return (
    <>
      <button
        className="inline-flex items-center hover:text-foreground"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (navigator.share) navigator.share({ url: permalink });
          else setShowShareDialog(true);
        }}
      >
        <Share className="inline-block h-6 w-6" />
        <span className="sr-only">{t('Share')}</span>
      </button>
      {showShareDialog ? (
        <ShareDialog
          onClose={() => setShowShareDialog(false)}
          onFailed={() => setShowShareDialog(false)}
          href={permalink}
          title={title}
        />
      ) : null}
    </>
  );
};

export const RepostButton = ({
  postFile,
  permalink,
}: {
  postFile: HomebaseFile<PostContent>;
  permalink: string;
}) => {
  const [isRepostDialogOpen, setIsReposeDialogOpen] = useState(false);
  const postContent = postFile.fileMetadata.appData.content;

  if (!postFile.fileId) return null;
  return (
    <>
      <button
        className={`inline-flex items-center hover:text-foreground`}
        onClick={(e) => {
          e.preventDefault();
          setIsReposeDialogOpen(!isRepostDialogOpen);
        }}
      >
        <Repost className="inline-block h-5 w-5" />
        <span className="sr-only">{t('Repost')}</span>
      </button>
      {isRepostDialogOpen ? (
        <RepostDialog
          embeddedPost={{
            ...postContent,
            authorOdinId: postFile.fileMetadata.originalAuthor,
            fileId: postFile.fileId,
            globalTransitId: postFile.fileMetadata.globalTransitId,
            lastModified: postFile.fileMetadata.updated,
            permalink,
            userDate: postFile.fileMetadata.appData.userDate ?? postFile.fileMetadata.created,
            previewThumbnail: postFile.fileMetadata.appData.previewThumbnail,
            payloads: postFile.fileMetadata.payloads,
          }}
          isOpen={isRepostDialogOpen}
          onClose={() => setIsReposeDialogOpen(false)}
          onFailed={() => setIsReposeDialogOpen(false)}
        />
      ) : null}
    </>
  );
};

export const EmojiSummary = ({
  context,
  className,
  reactionPreview,
}: {
  context: ReactionContext;
  className?: string;
  reactionPreview?: EmojiReactionSummary;
}) => {
  const { data: reactionSummary } = useEmojiSummary({
    context,
    reactionPreview: reactionPreview,
  }).fetch;
  const [isShowDetails, setIsShowDetails] = useState(false);

  return reactionSummary && reactionSummary.totalCount > 0 ? (
    <span onClick={(e) => e.stopPropagation()}>
      <span
        className={`hover:text-primary flex cursor-pointer flex-row items-center ${
          className ?? ''
        }`}
        onClick={() => setIsShowDetails(true)}
      >
        {reactionSummary.totalCount}
        <span className="text-foreground ml-1 flex flex-row pr-1">
          {reactionSummary.reactions.slice(0, 5).map((reaction) => (
            <span className="-mr-1 block rounded-full p-[2px] last:mr-0" key={reaction.emoji}>
              {reaction.emoji}
            </span>
          ))}
        </span>
      </span>
      {isShowDetails ? (
        <ReactionDetailsDialog
          isOpen={isShowDetails}
          onClose={() => setIsShowDetails(false)}
          context={context}
        />
      ) : null}
    </span>
  ) : null;
};

export const CommentSummary = ({
  context,
  onToggle,
  reactionPreview,
}: {
  context: ReactionContext;
  onToggle?: () => void;
  reactionPreview?: CommentsReactionSummary;
}) => {
  const { data: totalCount } = useCommentSummary({
    authorOdinId: context.odinId,
    channelId: context.channelId,
    postGlobalTransitId: context.target.globalTransitId,
    reactionPreview: reactionPreview,
  }).fetch;

  return totalCount ? (
    <>
      <span className="block">·</span>
      <button
        onClick={(e) => {
          if (onToggle) {
            e.preventDefault();
            onToggle();
          }
        }}
        className={`${
          onToggle
            ? 'text-primary hover:text-primary cursor-pointer text-opacity-80 hover:underline'
            : 'pointer-events-none'
        }`}
      >
        {totalCount} {(totalCount || 0) > 1 ? t('comments') : t('comment')}
      </button>
    </>
  ) : null;
};

/** The 💬 and its count, linking to the comments: while they are open, or when there are some, as in the reader. */
const CommentsLink = ({
  href,
  canComment,
  context,
  reactionPreview,
}: {
  href: string;
  canComment: boolean;
  context: ReactionContext;
  reactionPreview?: CommentsReactionSummary;
}) => {
  const count = useCommentCount(context, reactionPreview);
  if (!canComment && !count) return null;

  return (
    <Link
      to={href}
      onAuxClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 hover:text-foreground"
    >
      <Bubble className="inline-block h-6 w-6" />
      {count ? <span>{count}</span> : null}
      <span className="sr-only">{t('comments')}</span>
    </Link>
  );
};

const CommentTeaserList = ({
  reactionPreview,
  onExpand,
  isAll,
}: {
  reactionPreview?: CommentsReactionSummary;
  onExpand: () => void;
  /** All there are of them, and always a button to open them: where nothing else does */
  isAll?: boolean;
}) => {
  if (!reactionPreview) return null;
  if (!(isAll ? reactionPreview.totalCount : reactionPreview.comments.length)) return null;

  const allEncrypted =
    !!reactionPreview.comments.length &&
    reactionPreview.comments.every((comment) => comment.isEncrypted);
  return (
    <div className="mb-5">
      {isAll ? null : <hr className="mb-4 border-t-outline-variant"></hr>}

      <div
        className="flex cursor-pointer flex-col gap-[0.2rem]"
        onClick={(e) => {
          e.stopPropagation();
          onExpand();
        }}
      >
        {reactionPreview.comments.slice(0, isAll ? undefined : 3).map((comment, index) => (
          <CommentTeaser commentData={comment} key={index} />
        ))}
      </div>
      {reactionPreview?.totalCount > 3 || allEncrypted || isAll ? (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onExpand();
          }}
          className="text-primary text-sm font-bold text-opacity-80 hover:underline"
        >
          {`${!allEncrypted ? t('View') : t('Decrypt')} ${reactionPreview.totalCount} ${
            reactionPreview.totalCount > 1 ? t('comments') : t('comment')
          }`}
        </button>
      ) : null}
    </div>
  );
};

export const CommentList = ({
  context,
  canReact,
  login,
  composerFirst,
  threadClassName,
  preview,
}: {
  context: ReactionContext;
  canReact?: CanReactInfo;
  login?: () => void;
  /** The composer above the comments instead of below them */
  composerFirst?: boolean;
  /** Each comment and its replies in a box of their own, with this class */
  threadClassName?: string;
  /** What the post has of them: shown to a visitor who isn't signed in, until they open them */
  preview?: CommentsReactionSummary;
}) => {
  const isNobody = isSignedOut(useDotYouClientContext());
  const [isOpen, setIsOpen] = useState(!preview || !isNobody);
  const { data: comments, hasNextPage, fetchNextPage } = useComments({
    context,
    isEnabled: isOpen,
  }).fetch;
  const teasers = isOpen ? null : (
    <CommentTeaserList reactionPreview={preview} onExpand={() => setIsOpen(true)} isAll />
  );
  const newestFirst = comments?.pages.flatMap((page) => page.comments);
  // Under a composer at the top the newest come first, so a just-posted one shows right under it;
  // above one at the bottom, the oldest
  const flattenedComments = composerFirst ? newestFirst : newestFirst?.reverse();
  const composer = <CommentComposer context={context} canReact={canReact} login={login} />;
  const older = hasNextPage ? (
    <a
      className="text-primary cursor-pointer text-sm font-semibold text-opacity-80 hover:underline"
      onClick={() => fetchNextPage()}
    >
      {t('View older')}
    </a>
  ) : null;

  return (
    <>
      {composerFirst ? composer : older}
      {teasers}
      {flattenedComments?.map((comment, index) => {
        const key = comment.fileId ?? index;
        const thread = (
          <Comment context={context} canReact={canReact} commentData={comment} isThread={false} />
        );
        return threadClassName ? (
          <div className={threadClassName} key={key}>
            {thread}
          </div>
        ) : (
          <Fragment key={key}>{thread}</Fragment>
        );
      })}
      {composerFirst ? older : composer}
    </>
  );
};
