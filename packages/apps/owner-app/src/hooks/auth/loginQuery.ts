import { isZeroKnowledgeSharingModel } from '@homebase-id/js-lib/core';
import { stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { VAULT_DRIVE, ZK_DRIVE_NAMES } from '../../provider/app/wellKnownDrives';
import type { DriveUpgrade } from '../../provider/auth/ZeroKnowledgeProvider';

/**
 * Set by the server's verify link after a recovery email change (odin-core
 * SecurityVerificationController.VerifyRecoveryEmail): the login deals the recovery again.
 */
export const REDEAL_PARAM = 'redeal';
/**
 * Why the login was asked for again (REDEAL_PARAM): '1' after a recovery email change; 'app-key' for an app's
 * sign-in; 'drive-private' when an app sends the owner to upgrade one of its drives to zero knowledge
 * (`drive=<alias>&model=<private|selectiveShare>`), which needs the password; 'vault-private', the Vault app's
 * older form of it, makes Vault Private.
 */
export const REDEAL_APP_KEY = 'app-key';
export const REDEAL_VAULT_PRIVATE = 'vault-private';
export const REDEAL_DRIVE_PRIVATE = 'drive-private';
const REDEAL_REASONS = ['1', REDEAL_APP_KEY, REDEAL_VAULT_PRIVATE, REDEAL_DRIVE_PRIVATE] as const;
export type RedealReason = (typeof REDEAL_REASONS)[number];
export const DRIVE_PARAM = 'drive';
export const MODEL_PARAM = 'model';

/** The reason the login page was asked for again, when the query names a known one. */
export const redealReasonOf = (params: URLSearchParams): RedealReason | undefined =>
  REDEAL_REASONS.find((reason) => reason === params.get(REDEAL_PARAM));

// A drive's alias, with or without dashes
const isDriveAlias = (alias: string | null | undefined): alias is string =>
  !!alias && /^[0-9a-f]{32}$/i.test(alias.replace(/-/g, '')) && (alias.length === 32 || alias.length === 36);

/**
 * The drive an upgrade login asks to make zero knowledge, and as what: whichever drive the app names, as the request
 * wins (odin-core converts any drive it is asked to). Undefined for any other login, and for a request without a
 * drive's alias or a zero-knowledge model, which the page refuses rather than guessing.
 */
export const driveUpgradeOf = (params: URLSearchParams): DriveUpgrade | undefined => {
  const reason = redealReasonOf(params);
  const [alias, model] =
    reason === REDEAL_VAULT_PRIVATE
      ? [VAULT_DRIVE.alias, 'private']
      : reason === REDEAL_DRIVE_PRIVATE
        ? [params.get(DRIVE_PARAM), params.get(MODEL_PARAM)]
        : [];
  if (!isDriveAlias(alias) || !isZeroKnowledgeSharingModel(model)) return undefined;
  const name = ZK_DRIVE_NAMES.find((d) => stringGuidsEqual(d.drive.alias, alias))?.name;
  return { alias, name, sharingModel: model };
};
