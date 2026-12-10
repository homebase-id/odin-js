import { useSearchParams } from 'react-router-dom';
import { REDEAL_APP_KEY, RETURN_URL_PARAM, loginHref } from '../../hooks/auth/useAuth';
import { getDomainFromUrl, stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { getKnownOdinErrorMessages } from '@homebase-id/js-lib/core';
import { Helmet } from 'react-helmet-async';
import { MinimalLayout } from '../../components/ui/Layout/Layout';
import { useApps } from '../../hooks/apps/useApps';
import { RedactedAppRegistration } from '../../provider/app/AppManagementProviderTypes';
import { CompanyImage } from '../../components/Connection/CompanyImage/CompanyImage';
import { useEffect, useMemo, useState } from 'react';
import DrivePermissionView from '../../components/PermissionViews/DrivePermissionView/DrivePermissionView';
import PermissionView from '../../components/PermissionViews/PermissionView/PermissionView';
import Section from '../../components/ui/Sections/Section';
import {
  t,
  Label,
  Select,
  ActionButton,
  DomainHighlighter,
  useDotYouClient,
  getCancelRedirectUrl,
  getConsentFormAction,
} from '@homebase-id/common-app';
import { Arrow, Loader } from '@homebase-id/common-app/icons';
import { getDataVersionInfo } from '../../provider/system/DataConversionProvider';
import { getZkMasterKey, sealAppKeysForSignIn } from '../../provider/auth/ZeroKnowledgeProvider';

type AuthDuration = 'always' | 'for-1-year' | 'for-1-month' | 'for-1-week' | 'for-1-day' | 'never';

// https://frodo.dotyou.cloud/owner/youauth/consent?returnUrl=https%3A%2F%2Ffrodo.dotyou.cloud%2Fapi%2Fowner%2Fv1%2Fyouauth%2Fauthorize%3Fclient_id%3Dthirdparty.dotyou.cloud%26client_type%3Ddomain%26client_info%3D%26public_key%3DMIIBzDCCAWQGByqGSM49AgEwggFXAgEBMDwGByqGSM49AQECMQD%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252fv%252f%252f%252f%252f8AAAAAAAAAAP%252f%252f%252f%252f8wewQw%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f7%252f%252f%252f%252f%252fAAAAAAAAAAD%252f%252f%252f%252f8BDCzMS%252bn4j7n5JiOBWvj%252bC0ZGB2cbv6BQRIDFAiPUBOHWsZWOY2KLtGdKoXI7dPsKu8DFQCjNZJqoxmieh0AiWpnc6SCes2scwRhBKqHyiK%252biwU3jrHHHvMgrXRuHTtii6ebmFn3QeCCVCo4VQLyXb9VKWw6VF44cnYKtzYX3kqWJixvXZ6Yv5KS3Cn49B29KJoUfOnaMRO18LjACmCxzh1%252bgZ16Qx18kOoOXwIxAP%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f%252f8djTYH0Ny3fWBoNskiwp3rs7BlqzMUpcwIBAQNiAAR4FrrjXd5yPBMcqT9itSIha%252bQBrmHFNbkn3xBbuHUk%252fKM1Sb2MnKs9ZCMMlXyysxOddcpIaoM0EVCXkb66qe3Kr7bp0E38aMwSD6Wd5wx2qRTu7LDEmVh68nNe2ltDx3A%253d%26redirect_uri%3Dhttps%253a%252f%252fthirdparty.dotyou.cloud%253a7280%252fauthorization-code-callback%26permission_request%3D%26state%3Dbb45aa5d-7045-482c-a23a-e2b86449d660
const REDIRECT_URI_PARAM = 'redirect_uri';
const CLIENT_TYPE_PARAM = 'client_type';
const CLIENT_ID_PARAM = 'client_id';
// For a domain client, the name the redirect domain publishes for itself in
// /.well-known/youauth-client.json; the identity puts it here and discards whatever the original
// link carried. It is the domain's claim about itself, so it is only ever shown under the domain.
const CLIENT_INFO_PARAM = 'client_info';
const STATE_PARAM = 'state';
const PUBLIC_KEY_PARAM = 'public_key';
// An app asks for its zero-knowledge key (odin-core docs/zero-knowledge-drive-api-plan.md, step 3); the form then
// posts it sealed to the sign-in's public key, and the server hands it to the device with its token.
const ZK_APP_KEY_PARAM = 'zk_app_key';
const SEALED_ZK_APP_KEY_FIELD = 'zk_app_key_sealed';
const LOCKED_ZK_APP_KEY_FIELD = 'zk_app_key_locked';
const ALSO_APPS_PARAM = 'also_apps';
const ALSO_APPS_ZK_APP_KEYS_FIELD = 'also_apps_zk_app_keys';

type AppKey = { sealed: string; locked: string };

type SealedAppKey =
  | { state: 'none' }
  | { state: 'sealing' }
  | ({ state: 'sealed'; alsoApps: Record<string, AppKey> } & AppKey)
  | { state: 'needsPassword' }
  | { state: 'failed'; message: string };

// One sealing per sign-in: React may run the effect twice, and two first-time keys made at once would race (the
// server keeps one, and refuses consent naming the other)
const sealings = new Map<string, ReturnType<typeof sealAppKeysForSignIn>>();

/**
 * The apps' zero-knowledge keys sealed to this sign-in, when the app asked for them: with the zero-knowledge master key
 * this session holds since its password login, or, without one, a login to get it ('needsPassword').
 */
const useSealedAppKey = (
  clientId: string | null,
  alsoApps: string[],
  publicKey: string | null,
  wanted: boolean
): SealedAppKey => {
  const { getDotYouClient } = useDotYouClient();
  const [result, setResult] = useState<SealedAppKey>(
    wanted ? { state: 'sealing' } : { state: 'none' }
  );

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const settle = (value: SealedAppKey) => !cancelled && setResult(value);

    (async () => {
      if (!clientId || !publicKey)
        return settle({ state: 'failed', message: t('The sign-in request is incomplete') });

      const dotYouClient = getDotYouClient();
      const masterKey = await getZkMasterKey(dotYouClient);
      if (!masterKey) return settle({ state: 'needsPassword' });

      // A failed one is forgotten, so the effect running again (or a reload) tries again
      const sealing =
        sealings.get(publicKey) ??
        sealAppKeysForSignIn(dotYouClient, [clientId, ...alsoApps], publicKey, masterKey)
          .then((results) => {
            if ('error' in results[0]) throw results[0].error;
            return results;
          })
          .catch((error) => {
            sealings.delete(publicKey);
            throw error;
          });
      sealings.set(publicKey, sealing);

      const [own, ...others] = await sealing;
      if ('error' in own) throw own.error;
      const alsoAppsSealed: Record<string, AppKey> = {};
      for (const other of others) {
        if ('error' in other) {
          console.error(other.error);
          sealings.delete(publicKey);
        } else alsoAppsSealed[other.clientId] = { sealed: other.sealed, locked: other.locked };
      }
      settle({ state: 'sealed', sealed: own.sealed, locked: own.locked, alsoApps: alsoAppsSealed });
    })().catch((error) => {
      console.error(error);
      settle({
        state: 'failed',
        message:
          getKnownOdinErrorMessages(error) ??
          (error instanceof Error ? error.message : t('Something went wrong')),
      });
    });

    return () => {
      cancelled = true;
    };
  }, [clientId, alsoApps, publicKey, wanted]);

  return result;
};

/**
 * Sends the owner to the upgrade screen when their identity's data is behind, rather than letting
 * them consent into a sign-in that is about to fail.
 *
 * Logging in to approve a sign-in is itself what schedules the upgrade
 * (OwnerAuthenticationHandler -> VersionUpgradeScheduler), so the upgrade starts *during* this
 * flow: consent succeeds, and the code-for-token exchange a fraction of a second later is refused
 * with a 503 by VersionUpgradeMiddleware. Waiting here turns a failure into a few seconds of
 * spinner, and /owner/data-upgrade already polls to completion and follows returnUrl afterwards.
 *
 * Gated on anything other than upToDate, which includes the state this screen exists for: an
 * upgrade is scheduled when the owner authenticates and does not start until a job picks it up, so
 * between the two there is nothing running while an upgrade is certainly coming. That gap is
 * exactly what let the failing sign-in through, and `pending` is now its name.
 */
const useUpgradeRequired = () => {
  const { getDotYouClient } = useDotYouClient();
  const [required, setRequired] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    getDataVersionInfo(getDotYouClient())
      .then((info) => !cancelled && setRequired(!!info && info.upgradeState !== 'upToDate'))
      // Fail open. This is an infrastructure probe standing in front of login, so a probe that
      // cannot answer must not be the reason somebody cannot sign in; the worst case is the
      // pre-existing behaviour.
      .catch(() => !cancelled && setRequired(false));

    return () => {
      cancelled = true;
    };
  }, []);

  return required;
};

const YouAuthConsent = () => {
  const [searchParams] = useSearchParams();
  const returnUrl = searchParams.get(RETURN_URL_PARAM);
  const upgradeRequired = useUpgradeRequired();

  useEffect(() => {
    if (!upgradeRequired) return;

    // Come back to this very page once the data is current, consent included.
    const here = `${window.location.pathname}${window.location.search}`;
    window.location.href = `/owner/data-upgrade?${RETURN_URL_PARAM}=${encodeURIComponent(here)}`;
  }, [upgradeRequired]);

  if (!returnUrl) {
    console.error(
      'No returnUrl found, we cannot redirect back to the target domain... => Aborting youauth'
    );
    return null;
  }

  // Nothing is shown until the probe answers: rendering consent and then yanking it away once the
  // answer arrives would be worse than a brief spinner.
  if (upgradeRequired === undefined || upgradeRequired) {
    return (
      <MinimalLayout noShadedBg={true}>
        <section className="flex min-h-screen flex-col justify-center md:min-h-0 md:py-20">
          <div className="container mx-auto flex flex-row items-center gap-3 p-5">
            <Loader className="h-6 w-6" />
            <p>{upgradeRequired ? t('Updating your identity...') : t('One moment...')}</p>
          </div>
        </section>
      </MinimalLayout>
    );
  }

  // A separate component because hooks cannot follow the early returns above.
  return <YouAuthConsentForm returnUrl={returnUrl} />;
};

const YouAuthConsentForm = ({ returnUrl }: { returnUrl: string }) => {
  const [duration, setDuration] = useState<AuthDuration>('never');

  const returnUrlParams = new URL(returnUrl).searchParams;
  const clientType = returnUrlParams.get(CLIENT_TYPE_PARAM);
  const clientId = returnUrlParams.get(CLIENT_ID_PARAM);
  const targetReturnUrl = returnUrlParams.get(REDIRECT_URI_PARAM);
  const targetDomain = getDomainFromUrl(targetReturnUrl || undefined) || '';
  const clientName = returnUrlParams.get(CLIENT_INFO_PARAM)?.trim() || undefined;
  const wantsZkAppKey = clientType === 'app' && returnUrlParams.get(ZK_APP_KEY_PARAM) === '1';
  const alsoApps = useMemo(
    () =>
      (returnUrlParams.get(ALSO_APPS_PARAM) ?? '')
        .split(',')
        .map((app) => app.trim())
        .filter(
          (app, i, all) =>
            app && all.findIndex((other) => other.toLowerCase() === app.toLowerCase()) === i
        ),
    [returnUrl]
  );
  const sealedAppKey = useSealedAppKey(
    clientId,
    alsoApps,
    returnUrlParams.get(PUBLIC_KEY_PARAM),
    wantsZkAppKey
  );

  const doCancel = () =>
    (window.location.href = targetReturnUrl
      ? getCancelRedirectUrl(targetReturnUrl, returnUrlParams.get(STATE_PARAM))
      : '/owner');

  const consentRequirements = useMemo(() => {
    if (clientType === 'app') return undefined;

    const expiration = new Date();

    switch (duration) {
      case 'always':
        return {
          consentRequirementType: 'never',
        };
      case 'never':
        return {
          consentRequirementType: 'always',
        };
      case 'for-1-year':
        expiration.setFullYear(expiration.getFullYear() + 1);
        break;
      case 'for-1-month':
        expiration.setMonth(expiration.getMonth() + 1);
        break;
      case 'for-1-week':
        expiration.setDate(expiration.getDate() + 7);
        break;
      case 'for-1-day':
        expiration.setDate(expiration.getDate() + 1);
        break;
    }

    return {
      consentRequirementType: 'expiring',
      expiration: expiration.getTime(),
    };
  }, [duration]);

  return (
    <>
      <Helmet>
        <title>{`${t('Login')} | Homebase`}</title>
      </Helmet>
      <MinimalLayout noShadedBg={true}>
        <section className="flex min-h-screen flex-col justify-center md:min-h-0 md:py-20">
          <div className="container mx-auto p-5">
            <div className="max-w-[35rem]">
              {clientType === 'app' ? (
                <>
                  <AppDetails clientId={clientId || undefined} targetDomain={targetDomain} />
                  {alsoApps.length ? (
                    <AlsoAppsDetails
                      alsoApps={alsoApps}
                      keyFailed={
                        sealedAppKey.state === 'sealed'
                          ? alsoApps.filter((app) => !sealedAppKey.alsoApps[app])
                          : []
                      }
                    />
                  ) : null}
                </>
              ) : (
                <ServiceDetails targetDomain={targetDomain} clientName={clientName} />
              )}

              {clientType !== 'app' ? (
                <div className="my-auto mt-5 flex flex-col font-normal text-muted-foreground">
                  <Label htmlFor="duration">
                    {t('Auto-approve login requests from')} {targetDomain}
                  </Label>
                  <Select
                    name="duration"
                    defaultValue={duration}
                    onChange={(e) => setDuration(e.target.value as AuthDuration)}
                    className="mr-auto"
                  >
                    <option value="always">{t('Always')}</option>
                    <option value="for-1-year">{t('For 1 Year')}</option>
                    <option value="for-1-month">{t('For 1 Month')}</option>
                    <option value="for-1-week">{t('For 1 Week')}</option>
                    <option value="for-1-day">{t('For 1 Day')}</option>
                    <option value="never">{t('Ask Me Every Time')}</option>
                  </Select>
                </div>
              ) : null}

              {sealedAppKey.state === 'needsPassword' ? (
                <p className="mt-5">
                  {t('This app reads your private drives. Confirm your password to continue:')}{' '}
                  <a
                    className="underline"
                    href={loginHref(`${window.location.pathname}${window.location.search}`, {
                      redeal: REDEAL_APP_KEY,
                    })}
                  >
                    {t('Enter your password')}
                  </a>
                </p>
              ) : sealedAppKey.state === 'failed' ? (
                <p className="mt-5 text-destructive">{sealedAppKey.message}</p>
              ) : null}

              <div className="mt-8 flex flex-col gap-2 sm:flex-row-reverse">
                <form action={getConsentFormAction(returnUrl)} method="post" className="contents">
                  <input type="hidden" name="return_url" value={returnUrl} />
                  {sealedAppKey.state === 'sealed' ? (
                    <>
                      <input
                        type="hidden"
                        name={SEALED_ZK_APP_KEY_FIELD}
                        value={sealedAppKey.sealed}
                      />
                      <input
                        type="hidden"
                        name={LOCKED_ZK_APP_KEY_FIELD}
                        value={sealedAppKey.locked}
                      />
                      {Object.keys(sealedAppKey.alsoApps).length ? (
                        <input
                          type="hidden"
                          name={ALSO_APPS_ZK_APP_KEYS_FIELD}
                          value={JSON.stringify(sealedAppKey.alsoApps)}
                        />
                      ) : null}
                    </>
                  ) : null}
                  {consentRequirements ? (
                    <input
                      type="hidden"
                      name="consent_req"
                      value={JSON.stringify(consentRequirements)}
                    />
                  ) : null}
                  <ActionButton
                    type="primary"
                    className="w-full sm:w-auto"
                    icon={Arrow}
                    autoFocus
                    state={sealedAppKey.state === 'sealing' ? 'loading' : undefined}
                    disabled={wantsZkAppKey && sealedAppKey.state !== 'sealed'}
                  >
                    {t('Login')}
                  </ActionButton>
                </form>

                <ActionButton type="secondary" onClick={doCancel} className="w-full sm:w-auto">
                  {t('Cancel')}
                </ActionButton>
              </div>
            </div>
          </div>
        </section>
      </MinimalLayout>
    </>
  );
};

const ServiceDetails = ({
  targetDomain,
  clientName,
}: {
  targetDomain: string;
  clientName: string | undefined;
}) => {
  return (
    <>
      <div className="mb-5 flex flex-col sm:flex-row sm:items-center">
        <CompanyImage
          domain={targetDomain}
          className="w-24 flex-shrink-0 overflow-hidden rounded-full sm:mr-4"
        />

        <h1 className="text-3xl md:text-4xl">
          {t('Login to')} &quot;<DomainHighlighter>{targetDomain}</DomainHighlighter>
          &quot;
          {clientName ? (
            <small className="block text-sm">
              {t('Calling itself')} &quot;{clientName}&quot;
            </small>
          ) : null}
          <small className="block text-sm">
            &quot;<DomainHighlighter>{targetDomain}</DomainHighlighter>&quot;{' '}
            {t('is requesting to verify your identity.')}
          </small>
        </h1>
      </div>

      <div>
        <p className="mt-2">
          {t('By logging in you allow')} &quot;
          <DomainHighlighter>{targetDomain}</DomainHighlighter>&quot;{' '}
          {t('to verify your identity and personalise your experience')}
        </p>
      </div>
    </>
  );
};

const dateFormat: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
};

// An app's client_id is its app id or, from a device that knows only the slug, its slug (odin-core #1933).
// The server matches a slug regardless of case.
const GUID = /^\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?$/i;

const useAppByClientId = (clientId?: string) => {
  const { data: apps, isSuccess, isFetching } = useApps({ enabled: !!clientId }).fetchRegistered;

  return {
    app: apps?.find((app) =>
      clientId && GUID.test(clientId)
        ? stringGuidsEqual(app.appId, clientId.replace(/[{}]/g, ''))
        : app.appSlug?.toLowerCase() === clientId?.toLowerCase()
    ),
    // A failed or refreshing list doesn't say an app is missing
    isCurrent: isSuccess && !isFetching,
  };
};

const AppDetails = ({ clientId, targetDomain }: { clientId?: string; targetDomain: string }) => {
  const { app: appRegistration } = useAppByClientId(clientId);

  return (
    <>
      <div className="mb-5 flex flex-col sm:flex-row sm:items-center">
        <CompanyImage
          domain={targetDomain}
          className="w-24 flex-shrink-0 overflow-hidden rounded-full sm:mr-4"
        />

        <h1 className="text-3xl md:text-4xl">
          {t('Login to')}{' '}
          {!appRegistration ? (
            <>
              &quot;
              <DomainHighlighter>{targetDomain}</DomainHighlighter>
              &quot;
            </>
          ) : (
            <>&quot;{appRegistration?.name}&quot;</>
          )}
        </h1>
      </div>

      <div>
        <p className="mt-2">
          {t('By logging in you allow')} &quot;
          {appRegistration?.name}&quot;{' '}
          {t('to verify your identity and personalise your experience')}
        </p>
      </div>
      {appRegistration ? <AppGrantDetails appRegistration={appRegistration} /> : null}
    </>
  );
};

const AppGrantDetails = ({ appRegistration }: { appRegistration: RedactedAppRegistration }) => {
  const [isDetails, setIsDetails] = useState(false);

  return (
    <div className="py-5">
      <button
        onClick={() => setIsDetails(!isDetails)}
        className={`flex flex-row items-center ${isDetails ? 'font-bold' : 'text-sm italic'}`}
      >
        {t('Details')}{' '}
        <Arrow className={`ml-2 h-5 w-5 transition-transform ${isDetails ? 'rotate-90' : ''}`} />
      </button>
      {isDetails ? (
        <>
          <p className="mt-2">
            &quot;{appRegistration.name}&quot; {t('is registered on your identity since')}{' '}
            <span className="italic">
              {new Date(appRegistration.created).toLocaleDateString(undefined, dateFormat)}
            </span>{' '}
            {t('and has the following access on your identity')}:
          </p>
          {appRegistration.grant.permissionSet?.keys?.length ? (
            <Section>
              <div className="flex flex-col gap-4">
                {appRegistration.grant.permissionSet.keys.map((permissionLevel) => {
                  return <PermissionView key={`${permissionLevel}`} permission={permissionLevel} />;
                })}
              </div>
            </Section>
          ) : null}
          {appRegistration.grant?.driveGrants ? (
            <Section>
              <div className="flex flex-col gap-4">
                {appRegistration.grant.driveGrants.map((grant) => {
                  return (
                    <DrivePermissionView
                      key={`${grant.permissionedDrive.drive.alias}-${grant.permissionedDrive.drive.type}`}
                      driveGrant={grant}
                    />
                  );
                })}
              </div>
            </Section>
          ) : null}
        </>
      ) : null}
    </div>
  );
};

const AlsoAppsDetails = ({ alsoApps, keyFailed }: { alsoApps: string[]; keyFailed: string[] }) => (
  <div className="mt-5">
    <p>{t('It also logs in as these apps, each with its own access:')}</p>
    <div className="mt-2 flex flex-col gap-2">
      {alsoApps.map((clientId) => (
        <AlsoAppDetails
          key={clientId}
          clientId={clientId}
          keyFailed={keyFailed.includes(clientId)}
        />
      ))}
    </div>
  </div>
);

const AlsoAppDetails = ({ clientId, keyFailed }: { clientId: string; keyFailed: boolean }) => {
  const { app: appRegistration, isCurrent } = useAppByClientId(clientId);

  return (
    <div className="rounded-lg border p-3">
      <p className="font-bold">&quot;{appRegistration?.name ?? clientId}&quot;</p>
      {!appRegistration ? (
        isCurrent ? (
          <p className="text-sm text-muted-foreground">
            {t("This app isn't installed on your identity; it won't log in")}
          </p>
        ) : null
      ) : appRegistration.isRevoked ? (
        <p className="text-sm text-muted-foreground">
          {t("You revoked this app's access; it won't log in")}
        </p>
      ) : keyFailed ? (
        <p className="text-sm text-destructive">
          {t("This app's private drives can't be opened right now; it won't log in")}
        </p>
      ) : null}
      {appRegistration && !appRegistration.isRevoked ? (
        <AppGrantDetails appRegistration={appRegistration} />
      ) : null}
    </div>
  );
};

{
  /* <div className={`flex  ${isEditFriendlyName ? 'flex-col' : 'flex-row'}`}>
  <p className="flex flex-row items-center text-sm">
    <span>{t('Your current device:')}</span> {!isEditFriendlyName ? friendlyName : ''}
  </p>
  <div className="flex flex-row items-center">
    {isEditFriendlyName ? (
      <Input
        type="text"
        defaultValue={friendlyName}
        className="my-2 text-sm"
        onChange={(e) => setCustomFriendlyName(e.target.value)}
      />
    ) : null}

    <ActionButton
      icon={isEditFriendlyName ? Times : Pencil}
      onClick={() => setIsEditFriendlyName(!isEditFriendlyName)}
      type="mute"
    />
  </div>
</div> */
}

export default YouAuthConsent;
