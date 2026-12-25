import { lazy, ReactNode, Suspense } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Outlet,
  Navigate,
  useMatch,
} from 'react-router-dom';
import { Helmet, HelmetProvider } from 'react-helmet-async';
import { Layout } from '../components/ui/Layout/Layout';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import './App.css';

import InvitationCodeCheck from '../templates/InvitationCode/InvitationCodeCheck';

const ClaimIdentity = lazy(() => import('../templates/Provision/ClaimIdentity'));
const ProvisionOwnDomain = lazy(() => import('../templates/Provision/ProvisionOwnDomain'));

const queryClient = new QueryClient();
export const ROOT_PATH = '/sign-up';

import { config } from './config';
import { ErrorBoundary, NotFound } from '@homebase-id/common-app';
import { useConfiguration } from '../hooks/configuration/useConfiguration';
import { useFetchManagedDomainsApexes } from '../hooks/managedDomain/useManagedDomain';
import { useCheckSignup } from '../hooks/signupPass/useSignupPass';
import SignupRefused from '../components/SignupRefused/SignupRefused';
import { useRegionHostRouting } from '../hooks/region/useRegionHostRouting';
import { Loader } from '@homebase-id/common-app/icons';

function App() {
  // Before the flow starts, not just before the final POST: a name is checked
  // against one cluster's registry, so the whole flow has to run on the cluster
  // that will own the identity. Resolved above the query client so a cluster we
  // already know we are leaving is asked nothing at all.
  const isRoutingToRegionHost = useRegionHostRouting();

  return (
    <HelmetProvider>
      <Helmet>
        <meta name="v" content={import.meta.env.VITE_VERSION} />
        <meta name="description" content={`${config.brandName} - ${config.brandSlogan} `} />
        <title>{`Signup | ${config.brandName}`}</title>

        <link rel="apple-touch-icon" sizes="180x180" href={`/${config.id}/apple-touch-icon.png`} />
        <link rel="icon" type="image/png" sizes="32x32" href={`/${config.id}/favicon-32x32.png`} />
        <link rel="icon" type="image/png" sizes="16x16" href={`/${config.id}/favicon-16x16.png`} />
        <link rel="manifest" href={`/${config.id}/site.webmanifest`} />
        <meta name="msapplication-TileColor" content="#2b5797" />
        {config.id === 'ravenhosting' ? (
          <meta name="theme-color" content="#ff0000" />
        ) : (
          <>
            <meta name="theme-color" content="#f2f5f9" media="(prefers-color-scheme: light)" />
            <meta name="theme-color" content="#1b1c1f" media="(prefers-color-scheme: dark)" />
          </>
        )}
      </Helmet>
      {isRoutingToRegionHost ? (
        // Deliberately not <Layout>: its header and footer render <Link>, which
        // needs the Router this branch exists to avoid mounting
        <div className="flex min-h-screen flex-col text-foreground">
          <Loader className="m-auto h-20 w-20" />
        </div>
      ) : (
        <QueryClientProvider client={queryClient}>
          <Router>
            <Suspense fallback={<Layout />}>
              <Routes>
                <Route
                  path=""
                  element={
                    <Layout>
                      <Suspense>
                        <ErrorBoundary>
                          <RootRoute>
                            <Outlet />
                          </RootRoute>
                        </ErrorBoundary>
                      </Suspense>
                    </Layout>
                  }
                >
                  <Route path="/" element={<InvitationCodeCheck />}></Route>
                  <Route path={ROOT_PATH}>
                    <Route index={true} element={<DomainRedirect />} />
                    <Route path="managed-domain" element={<ClaimIdentity />} />
                    <Route path="own-domain" element={<ProvisionOwnDomain />} />
                    <Route
                      path="*"
                      element={
                        <Layout>
                          <NotFound />
                        </Layout>
                      }
                    />
                  </Route>
                </Route>
              </Routes>
            </Suspense>
          </Router>
          {/* <ReactQueryDevtools initialIsOpen={false} /> */}
        </QueryClientProvider>
      )}
    </HelmetProvider>
  );
}

const RootRoute = ({ children }: { children: ReactNode }) => {
  const {
    data: configuration,
    isLoading,
    isFetching: isFetchingConfiguration,
    refetch: refetchConfiguration,
  } = useConfiguration();
  const { data: signup, isLoading: isCheckingSignup, isFetching, refetch } = useCheckSignup();
  const isRoot = useMatch('/');

  if (isLoading || isCheckingSignup)
    return (
      <div className="flex flex-grow flex-col">
        <Loader className="m-auto h-20 w-20" />
      </div>
    );

  // Without the configuration nobody could tell whether a code is needed
  const refusal = signup && signup !== 'pass' ? signup : !configuration ? 'unavailable' : null;
  if (refusal)
    return (
      <SignupRefused
        refusal={refusal}
        isChecking={isFetching || isFetchingConfiguration}
        onRetry={() => Promise.all([refetchConfiguration(), refetch()])}
      />
    );

  if (configuration?.invitationCodeNeeded === false && !!isRoot) {
    // Keep the query string: returnUrl, plan-id, invitation-code and region all arrive on `/`.
    return <Navigate to={`${ROOT_PATH}${window.location.search}`} />;
  }

  return <>{children}</>;
};

const DomainRedirect = () => {
  const {
    fetchManagedDomainApexes: { data: managedDomainApexes, isLoading },
  } = useFetchManagedDomainsApexes();

  if (isLoading)
    return (
      <div className="flex flex-grow flex-col">
        <Loader className="m-auto h-20 w-20" />
      </div>
    );

  const target =
    managedDomainApexes && managedDomainApexes.length > 0 ? 'managed-domain' : 'own-domain';

  return <Navigate to={`${ROOT_PATH}/${target}${window.location.search}`} replace />;
};

export default App;
