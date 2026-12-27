import { describe, expect, it } from 'vitest';
import {
  DRIVE_PARAM,
  MODEL_PARAM,
  REDEAL_DRIVE_PRIVATE,
  REDEAL_PARAM,
  REDEAL_SIGN,
  REDEAL_VAULT_PRIVATE,
  TICKET_PARAM,
  driveUpgradeOf,
  redealReasonOf,
} from './loginQuery';
import { LOCATION_DRIVE, VAULT_DRIVE } from '../../provider/app/wellKnownDrives';

const upgradeLogin = (drive: string | null, model: string | null) => {
  const params = new URLSearchParams({ [REDEAL_PARAM]: REDEAL_DRIVE_PRIVATE });
  if (drive !== null) params.set(DRIVE_PARAM, drive);
  if (model !== null) params.set(MODEL_PARAM, model);
  return params;
};

describe('driveUpgradeOf: the request wins', () => {
  it('upgrades the Location drive, named', () => {
    expect(driveUpgradeOf(upgradeLogin(LOCATION_DRIVE.alias, 'selectiveShare'))).toEqual({
      alias: LOCATION_DRIVE.alias,
      name: 'Location',
      sharingModel: 'selectiveShare',
    });
  });

  it("upgrades any drive an app names with its ticket, without or with dashes", () => {
    for (const alias of ['0123456789abcdef0123456789abcdef', '01234567-89ab-cdef-0123-456789abcdef']) {
      const params = upgradeLogin(alias, 'private');
      params.set(TICKET_PARAM, 'fedcba9876543210fedcba9876543210');
      const upgrade = driveUpgradeOf(params);
      expect(upgrade?.alias).toBe(alias);
      expect(upgrade?.sharingModel).toBe('private');
      expect(upgrade?.name).toBeUndefined(); // the page calls it "this drive"
    }
  });

  it("carries the ticket the drive's own app got; without one, only a built-in private drive", () => {
    const ticket = '0123456789abcdef0123456789abcdef';
    const params = upgradeLogin('11111111111111111111111111111111', 'private');
    params.set(TICKET_PARAM, ticket);
    expect(driveUpgradeOf(params)?.ticket).toBe(ticket);
    params.set(TICKET_PARAM, 'not-a-ticket');
    expect(driveUpgradeOf(params)).toBeUndefined();
    expect(driveUpgradeOf(upgradeLogin(LOCATION_DRIVE.alias, 'selectiveShare'))?.ticket).toBeUndefined();
  });

  it("makes Vault private for the Vault app's older link", () => {
    const params = new URLSearchParams({ [REDEAL_PARAM]: REDEAL_VAULT_PRIVATE });
    expect(driveUpgradeOf(params)).toEqual({ alias: VAULT_DRIVE.alias, name: 'Vault', sharingModel: 'private' });
  });

  it('refuses a request without a drive alias or a zero-knowledge model', () => {
    expect(driveUpgradeOf(upgradeLogin(null, 'private'))).toBeUndefined();
    expect(driveUpgradeOf(upgradeLogin('not-a-drive', 'private'))).toBeUndefined();
    expect(driveUpgradeOf(upgradeLogin(LOCATION_DRIVE.alias, null))).toBeUndefined();
    expect(driveUpgradeOf(upgradeLogin(LOCATION_DRIVE.alias, 'collaborative'))).toBeUndefined();
  });
});

describe('the login asked for again before an app is given the permission to sign documents', () => {
  it('is a reason the login page knows, and upgrades no drive', () => {
    const params = new URLSearchParams({ [REDEAL_PARAM]: REDEAL_SIGN });
    expect(redealReasonOf(params)).toBe(REDEAL_SIGN);
    expect(driveUpgradeOf(params)).toBeUndefined();
  });
});
