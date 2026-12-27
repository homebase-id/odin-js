import { FormEventHandler, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { RETURN_URL_PARAM, useAuth, useValidateAuthorization } from '../../hooks/auth/useAuth';
import {
  REDEAL_APP_KEY,
  REDEAL_SIGN,
  REDEAL_DRIVE_PRIVATE,
  REDEAL_VAULT_PRIVATE,
  RedealReason,
  redealReasonOf,
} from '../../hooks/auth/loginQuery';
import { DriveUpgrade, UpgradeConfirm, driveUpgradeName } from '../../provider/auth/ZeroKnowledgeProvider';
import { sharingModelLabel } from '../../components/Drives/SharingModelLabel/sharingModelLabel';
import { useVerifyToken } from '../../hooks/auth/useVerifyToken';
import { MinimalLayout } from '../../components/ui/Layout/Layout';
import UrlNotifier from '../../components/ui/Layout/UrlNotifier/UrlNotifier';
import { Link, useSearchParams } from 'react-router-dom';
import { PasswordInput } from '../../components/Password/PasswordInput';
import {
  t,
  DomainHighlighter,
  Label,
  ActionButton,
  ErrorNotification,
  useDotYouClientContext,
} from '@homebase-id/common-app';
import { Loader, Arrow } from '@homebase-id/common-app/icons';

const UPGRADE_MESSAGE =
  'Enter your password to make {0} {1}: only your own devices will hold its key, not the server. There is no way back.';

const REDEAL_MESSAGES: Record<RedealReason, string> = {
  '1': 'Your recovery email changed. Log in once more so your recovery uses the new address.',
  [REDEAL_APP_KEY]:
    'This app reads your private drives. Enter your password once more to continue.',
  [REDEAL_SIGN]:
    'Enter your password once more to let an app sign documents as you, then save the permission again.',
  [REDEAL_VAULT_PRIVATE]: UPGRADE_MESSAGE,
  [REDEAL_DRIVE_PRIVATE]: UPGRADE_MESSAGE,
};

/** The drive an upgrade names, and the model it makes it in the console's words: "Private (zero knowledge)", say. */
const upgradeArgs = (upgrade: DriveUpgrade) => [
  driveUpgradeName(upgrade),
  sharingModelLabel(upgrade.sharingModel) ?? '',
];

/** The upgrade's button: "Make Filesync Private Share (zero knowledge)". */
const upgradeButtonLabel = (upgrade: DriveUpgrade) => t('Make {0} {1}', ...upgradeArgs(upgrade));

const UpgradeConfirmStep = ({
  upgrade,
  confirm,
  onContinue,
  onCancel,
}: {
  upgrade: DriveUpgrade;
  confirm: UpgradeConfirm;
  onContinue: () => Promise<void>;
  onCancel: () => void;
}) => {
  const [state, setState] = useState<'loading' | 'error' | 'success' | undefined>();
  const [error, setError] = useState<unknown>();
  const doContinue = async () => {
    setState('loading');
    try {
      await onContinue();
      setState('success');
    } catch (ex) {
      setState('error');
      setError(ex);
    }
  };

  return (
    <>
      <ErrorNotification error={error} />
      <p className="mb-4">{t('{0}? There is no way back.', upgradeButtonLabel(upgrade))}</p>
      {confirm.losesAnonymousReads ? (
        <div className="mb-4 rounded-md border border-warning bg-warning-container p-3 text-sm text-warning-container-contrast">
          {t('Anyone may read {0} now. Once it is zero knowledge, they no longer can.', driveUpgradeName(upgrade))}
        </div>
      ) : null}
      {confirm.losesFollowers ? (
        <div className="mb-4 rounded-md border border-warning bg-warning-container p-3 text-sm text-warning-container-contrast">
          {t('Followers get the posts of {0} now. Once it is zero knowledge, they no longer do.', driveUpgradeName(upgrade))}
        </div>
      ) : null}
      {confirm.devices.length ? (
        <div className="mb-4 rounded-md border border-warning bg-warning-container p-3 text-sm text-warning-container-contrast">
          <p className="mb-1">
            {t('These devices will see {0} as empty until they sign in again:', driveUpgradeName(upgrade))}
          </p>
          <ul className="list-disc pl-5">
            {confirm.devices.map((device, i) => (
              <li key={i}>
                {device.friendlyName} ({device.appSlug})
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ActionButton
        className="mt-6 w-full px-5 py-3"
        type="primary"
        icon={Arrow}
        state={state}
        size="none"
        onClick={doContinue}
      >
        {upgradeButtonLabel(upgrade)}
      </ActionButton>
      <ActionButton
        className="mt-3 w-full px-5 py-3"
        type="secondary"
        size="none"
        onClick={onCancel}
      >
        {t('Cancel')}
      </ActionButton>
    </>
  );
};

const Login = () => {
  const [password, setPassword] = useState(import.meta.env.DEV ? 'a' : '');
  const [passwordState, setPasswordState] = useState<'unknown' | 'pending' | 'ready'>('unknown');
  const [state, setState] = useState<'loading' | 'error' | 'success' | undefined>();
  const [error, setError] = useState<unknown | undefined>();
  const isAuthenticated = useDotYouClientContext().isAuthenticated();
  const {
    authenticate,
    driveUpgrade,
    upgradeConfirm,
    loggedInForUpgrade,
    continueUpgrade,
    cancelUpgrade,
    setFirstPassword,
    isPasswordSet,
    checkRedirectToReturn,
  } = useAuth();
  const [searchParams] = useSearchParams();
  const returnUrl = searchParams.get(RETURN_URL_PARAM);
  // Asked for again (REDEAL_REASONS): the form shows even to an owner who is logged in
  const redealReason = redealReasonOf(searchParams);
  const redeal = !!redealReason;
  // An upgrade naming a drive or model that doesn't upgrade this way: refused, not guessed at
  const badUpgrade = redealReason === REDEAL_DRIVE_PRIVATE && !driveUpgrade;
  const recoveryHref = returnUrl
    ? `/owner/account-recovery?${RETURN_URL_PARAM}=${encodeURIComponent(returnUrl)}`
    : '/owner/account-recovery';
  useValidateAuthorization();

  const doLogin: FormEventHandler = async (e) => {
    e.preventDefault();
    setState('loading');
    try {
      await authenticate(password);
      setState('success');
    } catch (ex) {
      setState('error');
      setError(ex);
      console.error(ex);
    }
    return false;
  };

  // In a normal use-case a user would be redirected to the firstRun page, when their password isn't set
  useEffect(() => {
    if (passwordState === 'unknown') {
      (async () => {
        if (!(await isPasswordSet())) {
          setPasswordState('pending');

          console.debug('forcing demo password');
          await setFirstPassword('a', '');
        }

        setPasswordState('ready');
      })();
    }
  }, []);

  const { data: hasValidToken, isFetched } = useVerifyToken();
  useEffect(() => {
    if (isFetched && hasValidToken && !redeal) checkRedirectToReturn();
  }, [isFetched, hasValidToken]);

  if (passwordState === 'unknown' || passwordState === 'pending' || (isAuthenticated && !redeal)) {
    return (
      <MinimalLayout noShadedBg={true} noPadding={true}>
        <ErrorNotification error={error} />
        <div className="h-screen">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col p-5">
            <div className="my-auto flex flex-col">
              <Loader className="mx-auto mb-10 h-20 w-20" />
              {!isAuthenticated ? <div className="text-center">{t('Configuring...')}</div> : null}
            </div>
          </div>
        </div>
      </MinimalLayout>
    );
  }

  return (
    <>
      <Helmet>
        <title>Login | Homebase</title>
      </Helmet>
      <MinimalLayout noShadedBg={true} noPadding={true}>
        <UrlNotifier />
        {/* Making a drive private can fail after the password was right: say why */}
        {driveUpgrade ? <ErrorNotification error={error} /> : null}
        <section className="body-font flex h-full pt-24">
          <div className="container m-auto h-full max-w-[35rem] p-5">
            <div className="">
              {driveUpgrade && upgradeConfirm ? (
                <UpgradeConfirmStep
                  upgrade={driveUpgrade}
                  confirm={upgradeConfirm}
                  onContinue={continueUpgrade}
                  onCancel={cancelUpgrade}
                />
              ) : (
                <form onSubmit={doLogin}>
                  <h1 className="mb-5 text-4xl">
                    Homebase | Login
                    <small className="block break-all text-muted-foreground sm:break-normal">
                      <DomainHighlighter>{window.location.hostname}</DomainHighlighter>
                    </small>
                  </h1>
                  {badUpgrade ? (
                    <p className="mb-4 text-destructive">
                      {t(
                        'This app asked to make a drive private that cannot be made private this way.'
                      )}
                    </p>
                  ) : redealReason ? (
                    <p className="mb-4 text-muted-foreground">
                      {t(
                        REDEAL_MESSAGES[redealReason],
                        ...(driveUpgrade ? upgradeArgs(driveUpgrade) : [])
                      )}
                    </p>
                  ) : null}
                  <div className="mb-4">
                    <Label htmlFor="password" className="text-sm leading-7">
                      Password
                    </Label>
                    <PasswordInput
                      name="password"
                      id="password"
                      autoFocus
                      required
                      onChange={(e) => setPassword(e.target.value)}
                      defaultValue={password}
                      autoComplete="current-password"
                    />
                  </div>
                  <ActionButton
                    className="mt-10 w-full px-5 py-3"
                    type="primary"
                    icon={Arrow}
                    state={state}
                    size="none"
                  >
                    {driveUpgrade ? upgradeButtonLabel(driveUpgrade) : t('login')}
                  </ActionButton>
                  <Link
                    to={recoveryHref}
                    className="mt-5 block text-center text-muted-foreground hover:underline"
                  >
                    {t('Forgot your password?')}
                  </Link>
                </form>
              )}
              {/* Outside the form: a button in it submits the login again */}
              {driveUpgrade && loggedInForUpgrade && error && !upgradeConfirm ? (
                <ActionButton
                  className="mt-3 w-full px-5 py-3"
                  type="secondary"
                  size="none"
                  onClick={cancelUpgrade}
                >
                  {t('Back without making it zero knowledge')}
                </ActionButton>
              ) : null}
            </div>
          </div>
        </section>
      </MinimalLayout>
    </>
  );
};

export default Login;
