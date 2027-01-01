import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArticleLoadingContext,
  ArticleReader,
  HOME_ROOT_PATH,
  PostDetailCard,
  RelatedArticles,
  t,
  useChannel,
  useDotYouClientContext,
  usePost,
} from '@homebase-id/common-app';
import Breadcrumbs from '../../../components/ui/Layout/Breadcrumbs/Breadcrumbs';
import { useState } from 'react';
import LoginDialog from '../../../components/Dialog/LoginDialog/LoginDialog';
import { captionToTitle } from '../../../hooks/title/captionToTitle';
import { useDocumentTitle } from '../../../hooks/title/useDocumentTitle';
import { NotReady, useFollowsHash } from '../../../app/PageText';
import { SiteNav } from '../../../components/ui/Layout/Header/Header';

const PostDetail = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { channelKey, postKey } = useParams();
  const { data: channel, isFetched: channelFetched } = useChannel({ channelKey }).fetch;
  const { data: postData, isLoading: postDataLoading } = usePost({
    channelKey,
    postKey,
  });

  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const isAuthenticated = dotYouClient.isAuthenticated();
  const [isLogin, setIsLogin] = useState(false);
  const followsHash = useFollowsHash();

  const post = postData?.fileMetadata.appData.content;
  useDocumentTitle(
    post &&
      ((post.type === 'Article' ? post.caption : captionToTitle(post.caption)) ||
        (channelFetched ? '' : undefined)),
    // The channel's name only once the post is there: not while it loads
    (post && channel?.fileMetadata.appData.content.name) || t('Posts')
  );

  if (!postData && !postDataLoading) {
    return (
      <section className="py-5">
        <div className="container mx-auto mb-10 px-5">{t('No post found')}</div>
      </section>
    );
  }

  if (postData && post?.type === 'Article') {
    return (
      <ArticleLoadingContext value={<NotReady />}>
        <ArticleReader
          channel={channel || undefined}
          postFile={postData}
          isOwner={isOwner}
          isAuthenticated={isAuthenticated}
          // The first page of the visit has no page of the site to go back to
          onBack={() => (location.key !== 'default' ? navigate(-1) : navigate(HOME_ROOT_PATH))}
          login={() => setIsLogin(true)}
          barEnd={<SiteNav />}
          followsHash={followsHash}
        />
        {/* On the reader's paper too, so no strip of the site's background shows below the article */}
        <div className="article-page">
          <RelatedArticles blog={postData} channel={channel || undefined} onPaper />
        </div>

        <LoginDialog
          isOpen={isLogin}
          onCancel={() => setIsLogin(false)}
          title={t('Login required')}
          returnPath={window.location.pathname}
        />
      </ArticleLoadingContext>
    );
  }

  return (
    <>
      <section className="py-5">
        <div className="mx-auto mb-10 max-w-3xl sm:px-5 lg:w-2/3">
          <Breadcrumbs
            levels={[
              { title: t('Posts') ?? '', href: `${HOME_ROOT_PATH}posts` },
              {
                title: channel?.fileMetadata.appData.content.name ?? '',
                href: `${HOME_ROOT_PATH}posts/${channel?.fileMetadata.appData.content.slug}`,
              },
              { title: post?.caption ?? '' },
            ]}
            className="text-sm"
          />
          <PostDetailCard
            channel={channel || undefined}
            postFile={postData || undefined}
            isOwner={isOwner}
            isAuthenticated={isAuthenticated}
            onNavigate={(path: string) => navigate(path)}
            login={() => setIsLogin(true)}
            showAuthorDetail={channel?.fileMetadata.appData.content.isCollaborative}
          />
        </div>
      </section>
      <LoginDialog
        isOpen={isLogin}
        onCancel={() => setIsLogin(false)}
        title={t('Login required')}
        returnPath={window.location.pathname}
      />
    </>
  );
};

export default PostDetail;
