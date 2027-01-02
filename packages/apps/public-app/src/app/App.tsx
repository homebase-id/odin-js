import { lazy, ReactNode, Suspense, useState } from 'react';
import {
  Route,
  Outlet,
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
  useMatch,
  useSearchParams,
} from 'react-router-dom';
import { Helmet, HelmetProvider } from 'react-helmet-async';
import { Layout, NoLayout } from '../components/ui/Layout/Layout';

import 'katex/dist/katex.min.css';
import './App.css';
import {
  DotYouClientProvider,
  ErrorBoundary,
  HOME_ROOT_PATH,
  LinkCardContext,
  NotFound,
  OdinQueryClient,
  PREVIEW_ROOT,
  useDotYouClientContext,
} from '@homebase-id/common-app';
import Header from '../components/ui/Layout/Header/Header';
import Footer from '../components/ui/Layout/Footer/Footer';

import { t, useSiteData } from '@homebase-id/common-app';
import { OwnPageOr } from '../templates/ActiveSite/OwnPageOr';
import { LoginBox } from '../components/Auth/LoginBox/LoginBox';
import { useValidateAuthorization } from '../hooks/auth/useAuth';
import { LinkCard } from '../components/Post/LinkCard';
import { WithPageData } from './PageData';
import { NotReady, ReplacePageText } from './PageText';

const Home = lazy(() => import('../templates/Home/Home'));
const PostOverview = lazy(() => import('../templates/Posts/Overview/PostOverview'));
const PostDetail = lazy(() => import('../templates/Posts/Detail/PostDetail'));
const PostImageDetail = lazy(() => import('../templates/Posts/Detail/PostImageDetail'));
const LinksPage = lazy(() => import('../templates/LinksPage/LinksPage'));
const PreviewPage = lazy(() => import('../templates/PreviewPage/PreviewPage'));
const HomePreview = lazy(() => import('../templates/HomePreview/HomePreview'));
const YouAuthFinalizer = lazy(() => import('../templates/YouAuthFinalizer/YouAuthFinalizer'));
const CardEmbed = lazy(() => import('../cards/CardEmbed'));
const CardApp = lazy(() => import('../cards/CardApp'));

const Ping = lazy(() => import('../templates/Ping/Ping'));

/** What a page is about, in one <main>, as the server's text of it has one. A site has its own, which leaves out its menu */
const Main = () => (
  <main className="flex grow flex-col">
    <Outlet />
  </main>
);

/** The pages between the site's header and footer */
export const PAGES = (
  <>
    <Route element={<OwnPageOr />}>
      <Route element={<Main />}>
        <Route index={true} element={<Home />} />
        <Route path="about" element={<Home />} />
        <Route path="links" element={<Home />} />
        <Route path="posts" element={<Home />} />
        <Route path="connections" element={<Home />} />
      </Route>
    </Route>

    <Route element={<Main />}>
      <Route path="posts/:channelKey" element={<PostOverview />} />
      <Route path="posts/:channelKey/:postKey" element={<PostDetail />} />
      <Route path="posts/:channelKey/:postKey/:attachmentKey" element={<PostImageDetail />} />

      <Route path="linked" element={<LinksPage />} />
      <Route path="ping" element={<Ping />} />
    </Route>

    <Route path="home-preview" element={<HomePreview />} />
    <Route element={<OwnPageOr loading={null} />}>
      <Route element={<Main />}>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Route>
  </>
);

function App() {
  const router = createBrowserRouter(
    createRoutesFromElements(
      <>
        <Route
          path={HOME_ROOT_PATH}
          element={
            <Layout>
              <Suspense fallback={<NotReady />}>
                <ErrorBoundary>
                  <Outlet />
                </ErrorBoundary>
                <ReplacePageText />
              </Suspense>
            </Layout>
          }
        >
          <Route path="action" element={<ActionRedirect />} />
          <Route path="authorization-code-callback" element={<YouAuthFinalizer />} />
          <Route
            path=""
            element={
              <PublicRoute>
                <Header />
                <Outlet />
                <Footer className="mt-auto" />
              </PublicRoute>
            }
          >
            {PAGES}
          </Route>
        </Route>
        <Route
          path={PREVIEW_ROOT}
          element={
            <NoLayout>
              <PreviewPage />
            </NoLayout>
          }
        />
        <Route path="/card" element={<CardRoute />} />
      </>
    )
  );

  return (
    <HelmetProvider>
      <Helmet>
        <meta name="v" content={import.meta.env.VITE_VERSION} />
      </Helmet>
      <OdinQueryClient app="public" type="indexeddb">
        <DotYouClientProvider>
          <WithPageData>
            <LinkCardContext value={LinkCard}>
              <RouterProvider router={router} />
            </LinkCardContext>
          </WithPageData>
        </DotYouClientProvider>
      </OdinQueryClient>
    </HelmetProvider>
  );
}

/** The site's pages, or a placeholder while the owner has the homepage off */
export const PublicRoute = ({ children }: { children: ReactNode }) => {
  const dotYouClient = useDotYouClientContext();

  useValidateAuthorization();
  const isAuthenticated = dotYouClient.isAuthenticated();
  const isOwner = dotYouClient.isOwner();

  const [searchParams] = useSearchParams();
  const { data: siteData, isFetched: siteDataFetched } = useSiteData();
  // The owner can try a site before turning the homepage on
  const isPreview = !!useMatch('/home-preview') && isOwner && isAuthenticated;

  const [isLogin, setIsLogin] = useState(false);

  if (
    !isPreview &&
    siteData &&
    siteDataFetched &&
    (!siteData.home?.templateSettings?.themeId || siteData.home?.templateSettings?.themeId === '0')
  ) {
    return (
      <main className="flex min-h-screen">
        <span className="m-auto text-center">
          {!isLogin ? (
            <>
              {t('This is a registered')}{' '}
              <a
                href="https://homebase.id"
                className="text-primary"
                target="_blank"
                rel="norerrer noreferrer"
              >
                Homebase
              </a>{' '}
              {t('identity')}
              {isOwner ? (
                <small className="mt-1 block">
                  {t('Select a website theme and make yourself known on the internet!')}{' '}
                  <a href="/owner/profile/homepage" className="underline">
                    {t('Start')}!
                  </a>
                </small>
              ) : !isAuthenticated ? (
                <small className="mt-1 block">
                  <button
                    type="button"
                    onClick={() => setIsLogin(true)}
                    className="cursor-pointer underline"
                  >
                    {t('Login')}
                  </button>
                </small>
              ) : null}
            </>
          ) : (
            <>
              <LoginBox />
              <small className="block">
                <button
                  type="button"
                  onClick={() => setIsLogin(false)}
                  className="cursor-pointer underline"
                >
                  {t('Cancel')}
                </button>
              </small>
            </>
          )}
        </span>
      </main>
    );
  }

  // Remove the youauth-logon param from the url if we are alrady logged on
  if ((isAuthenticated || isOwner) && searchParams.has('youauth-logon'))
    window.history.replaceState(null, '', window.location.pathname);

  return <>{children}</>;
};

const CardRoute = () => {
  const [searchParams] = useSearchParams();
  const host = searchParams.get('host');
  // App mode renders only what the app sends; NoLayout would fetch the site data
  if (host === 'app' || host === 'frame')
    return (
      <Suspense fallback={<></>}>
        <CardApp host={host} />
      </Suspense>
    );

  return (
    <NoLayout>
      <ErrorBoundary>
        <Suspense fallback={<></>}>
          <CardEmbed />
        </Suspense>
      </ErrorBoundary>
    </NoLayout>
  );
};

const ActionRedirect = () => {
  const dotYouClient = useDotYouClientContext();

  const isAuthenticated = dotYouClient.isAuthenticated();
  const [searchParams] = useSearchParams();

  const host = dotYouClient.getRoot();
  if (isAuthenticated && host) {
    console.debug('[AUTHENTICATED]: Redirect to action after login');
    window.location.href = `${host}${searchParams.get('targetPath')}`;

    return null;
  }

  return <></>;
};

export default App;
