import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { invalidateVerifyToken, useVerifyToken } from './useVerifyToken';
import {
  authenticate as authenticateOwner,
  isPasswordSet as isPasswordSetOwner,
  setFirstPassword as setFirstOwnerPassword,
  resetPassword as resetOwnerPassword,
  changePassword as setNewOwnerPassword, canUseAutoRecovery,
} from '../../provider/auth/AuthenticationProvider';
import { uint8ArrayToBase64 } from '@homebase-id/js-lib/helpers';
import { ApiType } from '@homebase-id/js-lib/core';
import {
  DriveUpgrade,
  UpgradeConfirm,
  ensureZeroKnowledgeKeys,
  getDevicesWithoutAppKey,
  getOwnDriveByAlias,
  makeDriveZeroKnowledge,
} from '../../provider/auth/ZeroKnowledgeProvider';
import {
  HOME_SHARED_SECRET,
  OwnerClient,
  OWNER_SHARED_SECRET,
  OWNER_ZK_MASTER_KEY,
  STORAGE_IDENTITY_KEY,
  logoutOwnerAndAllApps,
  logoutPublicSession,
  t,
  useDotYouClient,
} from '@homebase-id/common-app';
import { useQueryClient } from '@tanstack/react-query';
import { REDEAL_APP_KEY, REDEAL_PARAM, REDEAL_SIGN, driveUpgradeOf, redealReasonOf } from './loginQuery';
import { forgetRecoveryKey } from '../../provider/auth/SecurityRecoveryProvider';

const ZERO_KNOWLEDGE_KEYS_TIMEOUT_MS = 10_000;

export const SETUP_PATH = '/owner/setup';

export const LOGIN_PATH = '/owner/login';
export const FIRSTRUN_PATH = '/owner/firstrun';
export const RECOVERY_PATH = '/owner/account-recovery';
export const SHAMIR_RECOVERY_PATH = '/owner/shamir-account-recovery';


export const RETURN_URL_PARAM = 'returnUrl';
export const HOME_PATH = '/owner';
/**
 * The login page, coming back to `returnUrl` after login when there is one. `redeal`: shown even to an
 * owner who is logged in (REDEAL_PARAM).
 */
export const loginHref = (
  returnUrl: string | null,
  options?: { redeal?: boolean | typeof REDEAL_APP_KEY | typeof REDEAL_SIGN }
) => {
  const query = new URLSearchParams();
  if (options?.redeal) query.set(REDEAL_PARAM, options.redeal === true ? '1' : options.redeal);
  if (returnUrl) query.set(RETURN_URL_PARAM, returnUrl);
  const search = query.toString();
  return search ? `${LOGIN_PATH}?${search}` : LOGIN_PATH;
};

const AUTH_FLOW_PATHS = [
  LOGIN_PATH,
  FIRSTRUN_PATH,
  RECOVERY_PATH,
  SHAMIR_RECOVERY_PATH,
  SETUP_PATH,
];

const isAuthFlowPath = (pathname: string): boolean =>
  AUTH_FLOW_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

// Schemes we refuse to navigate to (XSS / local-file risks). Everything else is
// allowed: `http(s)` for web apps and custom schemes for native mobile/desktop apps.
const BLOCKED_RETURN_SCHEMES = ['javascript:', 'data:', 'vbscript:', 'blob:', 'file:'];

// Returns the raw returnUrl if it parses and isn't a blocked scheme; otherwise undefined.
export const resolveReturnUrl = (returnUrl: string | null): string | undefined => {
  if (!returnUrl) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(returnUrl, window.location.origin);
  } catch {
    return undefined;
  }

  if (BLOCKED_RETURN_SCHEMES.includes(parsed.protocol.toLowerCase())) return undefined;

  return returnUrl;
};

// A returnUrl handed in by a Homebase app that launched signup and wants the user back once the
// identity is set up. Only our own custom schemes: an https target here would be an open redirect
// out of a brand-new identity, straight into a page well placed to ask for the password that was
// just chosen. Distinct from isSafeReturnUrl, which covers same-origin navigation and rejects
// every non-http scheme.
// ponytail: scheme allowlist, not a host allowlist — enough for the mobile clients. A web caller
// would need an explicit origin allowlist, which is a decision for whoever adds one.
export const isAppReturnUrl = (url: string | null | undefined): url is string =>
  !!url && /^homebase[a-z0-9-]*:\/\//i.test(url);

// A native app's loopback listener (http://localhost:{port}/…), as a desktop app receives a redirect
const isLoopbackUrl = (url: string | null | undefined): url is string => {
  if (!url) return false;
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  } catch {
    return false;
  }
};

// An app's return after upgrading its drive to zero knowledge: this origin, one of our own app schemes (as the
// signup's), or a desktop app's loopback listener
const isDriveUpgradeReturnUrl = (url: string | null | undefined): url is string =>
  isSafeReturnUrl(url) || isAppReturnUrl(url) || isLoopbackUrl(url);

// Accepts path-relative URLs ("/foo") and same-origin absolute URLs
// (the backend issues those for the youauth/authorize flow).
// Rejects protocol-relative ("//evil"), backslash-prefixed ("/\evil"), cross-origin,
// and non-http schemes ("javascript:", "data:", etc).
export const isSafeReturnUrl = (url: string | null | undefined): url is string => {
  if (!url) return false;
  try {
    // Parsed as the browser will: it drops tabs and line breaks, so "/\t/evil" is another site
    const { protocol, origin } = new URL(url, window.location.origin);
    // A blob: address has the origin of the page that made it
    return ['http:', 'https:'].includes(protocol) && origin === window.location.origin;
  } catch {
    return false;
  }
};

export const useValidateAuthorization = () => {
  const { hasSharedSecret } = useDotYouClient();
  const { data: hasValidToken, isFetched } = useVerifyToken();

  useEffect(() => {
    if (isFetched && hasValidToken !== undefined) {
      if (!hasValidToken && hasSharedSecret) {
        const params = new URLSearchParams(window.location.search);
        console.warn('Token is invalid, logging out..');
        const existing = params.get(RETURN_URL_PARAM);
        const safeExisting = isSafeReturnUrl(existing) ? existing : null;
        // Skip capture on auth-flow pages: those URLs may carry one-time tokens
        // (recovery `token`/`id`, etc.) that shouldn't be persisted in history.
        const captured = isAuthFlowPath(window.location.pathname)
          ? null
          : window.location.pathname + window.location.search;
        // The login page asked for again lands on itself, so its reason and an app's return survive
        const onRedealLogin = window.location.pathname === LOGIN_PATH && !!redealReasonOf(params);
        logoutOwnerAndAllApps(
          safeExisting ?? captured ?? undefined,
          onRedealLogin ? window.location.search : undefined
        );
      }
    }
  }, [hasValidToken, hasSharedSecret]);
};

export const useAuth = () => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const driveUpgrade = driveUpgradeOf(searchParams);
  const [namedUpgrade, setNamedUpgrade] = useState<DriveUpgrade>();
  // The context's client was made before this login, so it can't say whether the login went through
  const [loggedInForUpgrade, setLoggedInForUpgrade] = useState(false);
  // An upgrade waits after the login while devices would lose the drive: the owner reads which, then continues
  const [upgradeConfirm, setUpgradeConfirm] = useState<UpgradeConfirm>();
  // Kept only while the owner reads that warning: the upgrade still needs the password
  const pendingUpgrade = useRef<{ ownerClient: OwnerClient; password: string }>(undefined);

  const authenticate = async (password: string) => {
    // Cleanup the public session: (There might have been a public login already in place)
    await logoutPublicSession();

    window.localStorage.removeItem(HOME_SHARED_SECRET);
    window.localStorage.removeItem(STORAGE_IDENTITY_KEY);

    const response = await authenticateOwner(password);
    if (!response) return false;
    // Only now: a wrong password on the redeal login (shown to an owner who is logged in) must leave
    // that session's key alone
    window.localStorage.removeItem(OWNER_ZK_MASTER_KEY);

    // A login ends recovery mode on the server, so a recovering browser's throwaway key is spent
    forgetRecoveryKey();

    // Store the owner items:
    window.localStorage.setItem(OWNER_SHARED_SECRET, uint8ArrayToBase64(response.sharedSecret));
    invalidateVerifyToken(queryClient);

    // The only moment the browser has the password: make or open the zero-knowledge keys. The
    // redirect waits for it, but never for long, and a failure never fails the login; the next
    // login tries again. Each step is safe to cut off: nothing is used until it is saved.
    const ownerClient = new OwnerClient({
      api: ApiType.Owner,
      sharedSecret: response.sharedSecret,
    });
    const keys = ensureZeroKnowledgeKeys(ownerClient, password);
    try {
      await Promise.race([
        keys,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('timed out')), ZERO_KNOWLEDGE_KEYS_TIMEOUT_MS)
        ),
      ]);
    } catch (error) {
      console.error('Zero-knowledge keys', error);
    }

    // An app's password confirm for upgrading its drive: it needs the keys above, so it waits for them past the time
    // limit. A failure throws, so the page shows it; the owner is logged in by now and can enter the password again.
    if (driveUpgrade) {
      setLoggedInForUpgrade(true);
      await keys.catch(() => undefined);
      const drive = await getOwnDriveByAlias(ownerClient, driveUpgrade.alias);
      // Refused before the drive's key is asked for: a link may name any alias
      if (!drive) throw new Error(t('This app asked to make a drive private that does not exist'));
      const named = { ...driveUpgrade, name: driveUpgrade.name || drive.name };
      setNamedUpgrade(named);
      if (!drive.zkMasterKeyEncryptedStorageKey) {
        // A list that can't be read warns about nothing
        const devices = await getDevicesWithoutAppKey(ownerClient, driveUpgrade.alias).catch(
          (error) => {
            console.warn('The devices without their app key could not be listed', error);
            return [];
          }
        );
        // The conversion turns these off (odin-core DriveSettings.FitForConversion)
        const losesAnonymousReads = drive.allowAnonymousReads || !!drive.allowCdn;
        const losesFollowers = !!drive.allowSubscriptions;
        // Confirmed by the drive's own name when the link didn't name it, and with what it costs (plan 4.3)
        if (!driveUpgrade.name || devices.length || losesAnonymousReads || losesFollowers) {
          pendingUpgrade.current = { ownerClient, password };
          setUpgradeConfirm({ devices, losesAnonymousReads, losesFollowers });
          return true;
        }
        await makeDriveZeroKnowledge(ownerClient, password, named);
      }
    }

    checkRedirectToReturn();
    return true;
  };

  /** The upgrade the owner continues after reading which devices would see the drive empty. */
  const continueUpgrade = async () => {
    const pending = pendingUpgrade.current;
    const upgrade = namedUpgrade ?? driveUpgrade;
    if (!upgrade || !pending) return;
    await makeDriveZeroKnowledge(pending.ownerClient, pending.password, upgrade);
    pendingUpgrade.current = undefined;
    checkRedirectToReturn();
  };

  /** Back to the app without the upgrade. */
  const cancelUpgrade = () => {
    pendingUpgrade.current = undefined;
    checkRedirectToReturn();
  };

  const finalizeRegistration = async (
    newPassword: string,
    firstRunToken: string
  ): Promise<void> => {
    await setFirstOwnerPassword(newPassword, firstRunToken);
  };

  // Redirects back to returnUrls; Explicitly uses window navigation to ensure that the anonymous state doesn't stick on the rootRoute
  const checkRedirectToReturn = () => {
    if (window.location.pathname === LOGIN_PATH || window.location.pathname === FIRSTRUN_PATH) {
      const returnUrl = searchParams.get(RETURN_URL_PARAM);
      const allowed = driveUpgrade ? isDriveUpgradeReturnUrl : isSafeReturnUrl;
      window.location.href = allowed(returnUrl) ? returnUrl : HOME_PATH;
    }
  };

  return {
    authenticate,
    driveUpgrade: namedUpgrade ?? driveUpgrade,
    upgradeConfirm,
    loggedInForUpgrade,
    continueUpgrade,
    cancelUpgrade,
    checkRedirectToReturn,
    setFirstPassword: setFirstOwnerPassword,
    resetPassword: resetOwnerPassword,
    changePassword: setNewOwnerPassword,
    finalizeRegistration,
    isPasswordSet: isPasswordSetOwner,
    canUseAutoRecovery
  };
};

export const websocketDrives = [];
