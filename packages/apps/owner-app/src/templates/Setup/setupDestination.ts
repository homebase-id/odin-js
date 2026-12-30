import { CHAT_ROOT_PATH } from '@homebase-id/common-app';
import { HOME_PATH, isAppReturnUrl } from '../../hooks/auth/useAuth';

const isOwnerHome = (url: string) => url === HOME_PATH || url === `${HOME_PATH}/`;

/** Where the setup page sends the owner once their identity is set up. */
export const setupDestination = ({
  appReturnUrl,
  returnUrl,
  finishedHere,
  hostname,
}: {
  appReturnUrl: string | null;
  returnUrl: string | null;
  // False for an identity that was already set up when the page opened
  finishedHere: boolean;
  hostname: string;
}): string => {
  if (isAppReturnUrl(appReturnUrl)) {
    const target = new URL(appReturnUrl);
    target.searchParams.set('domain', hostname);
    return target.toString();
  }

  // RootRoute sends a new owner here with its own home as the returnUrl
  if (finishedHere && (!returnUrl || isOwnerHome(returnUrl))) return CHAT_ROOT_PATH;

  return returnUrl || HOME_PATH;
};
