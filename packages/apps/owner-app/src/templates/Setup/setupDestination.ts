import { CHAT_ROOT_PATH } from '@homebase-id/common-app';
import { HOME_PATH, isAppReturnUrl, isSafeReturnUrl } from '../../hooks/auth/useAuth';

const isOwnerHome = (url: string) => url === HOME_PATH || url === `${HOME_PATH}/`;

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

  const destination = isSafeReturnUrl(returnUrl) ? returnUrl : HOME_PATH;
  // RootRoute sends a new owner here with its own home as the returnUrl
  return finishedHere && isOwnerHome(destination) ? CHAT_ROOT_PATH : destination;
};
