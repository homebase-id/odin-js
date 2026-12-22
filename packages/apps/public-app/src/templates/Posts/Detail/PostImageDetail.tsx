import {
  PostImageDetailCard,
  t,
  useChannel,
  useDotYouClientContext,
  usePost,
} from '@homebase-id/common-app';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMemo, useState } from 'react';
import LoginDialog from '../../../components/Dialog/LoginDialog/LoginDialog';
import { captionToTitle } from '../../../hooks/title/captionToTitle';
import { useDocumentTitle } from '../../../hooks/title/useDocumentTitle';

const PostImageDetail = () => {
  const { channelKey, postKey, attachmentKey } = useParams();
  const { data: channel, isFetched: channelFetched } = useChannel({ channelKey }).fetch;
  const { data: postData } = usePost({
    channelKey,
    postKey,
  });

  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const isAuthenticated = dotYouClient.isAuthenticated();
  const [isLogin, setIsLogin] = useState(false);
  const location = useLocation();
  const state = location.state as Record<string, unknown> | undefined;
  const navigate = useNavigate();

  const rootUrl = useMemo(() => {
    const paths = window.location.pathname.split('/');
    paths.pop();
    return paths.join('/');
  }, [window.location.pathname]);

  const post = postData?.fileMetadata.appData.content;
  useDocumentTitle(
    post &&
      ((post.type === 'Article' ? post.caption : captionToTitle(post.caption)) ||
        (channelFetched ? '' : undefined)),
    // The channel's name only once the post is there: not while it loads
    (post && channel?.fileMetadata.appData.content.name) || t('Posts')
  );

  return (
    <>
      <div className="absolute inset-0 z-40 bg-page-background bg-opacity-90 backdrop-blur-sm lg:fixed lg:overflow-hidden">
        <PostImageDetailCard
          channel={channel || undefined}
          postFile={postData || undefined}
          attachmentKey={attachmentKey}
          onClose={() => navigate(state?.referrer || -1, { preventScrollReset: true })}
          navigate={(path: string) =>
            navigate(path, { state: location.state, preventScrollReset: true })
          }
          rootUrl={rootUrl}
          isOwner={isOwner}
          isAuthenticated={isAuthenticated}
          login={() => setIsLogin(true)}
        />
      </div>

      <LoginDialog
        isOpen={isLogin}
        onCancel={() => setIsLogin(false)}
        title={t('Login required')}
        returnPath={window.location.pathname}
      />
    </>
  );
};

export default PostImageDetail;
