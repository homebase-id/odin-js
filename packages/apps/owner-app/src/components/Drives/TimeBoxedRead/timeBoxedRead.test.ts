import { describe, expect, it, vi } from 'vitest';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ t: (text: string) => text }));

import { DrivePermissionType } from '@homebase-id/js-lib/core';
import { DriveGrant } from '@homebase-id/js-lib/network';
import { timeBoxedReadLabel, timeBoxedReadSeconds } from './timeBoxedRead';

const grant = (...permission: DrivePermissionType[]): DriveGrant => ({
  permissionedDrive: { drive: { alias: 'a', type: 't' }, permission },
});

describe('timeBoxedReadSeconds', () => {
  it('is nothing while no grant on the drive allows a time-boxed read', () => {
    expect(timeBoxedReadSeconds(undefined, [])).toBeUndefined();
    expect(
      timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '3600' }, [grant(DrivePermissionType.Read)])
    ).toBeUndefined();
  });

  it("is the drive's own window", () => {
    expect(
      timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '3600' }, [
        grant(DrivePermissionType.ConditionalTemporalRead),
      ])
    ).toBe(3600);
  });

  it("is the server's 7 days where the drive states none, or one the server ignores", () => {
    const grants = [grant(DrivePermissionType.Read, DrivePermissionType.ConditionalTemporalRead)];
    expect(timeBoxedReadSeconds(undefined, grants)).toBe(7 * 24 * 60 * 60);
    expect(timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '0' }, grants)).toBe(7 * 24 * 60 * 60);
    expect(timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: 'soon' }, grants)).toBe(
      7 * 24 * 60 * 60
    );
  });
});

describe('timeBoxedReadLabel', () => {
  it('says the window in the largest unit that divides it', () => {
    expect(timeBoxedReadLabel(7 * 24 * 60 * 60)).toBe('7 days');
    expect(timeBoxedReadLabel(24 * 60 * 60)).toBe('1 day');
    expect(timeBoxedReadLabel(5400)).toBe('90 minutes');
    expect(timeBoxedReadLabel(4)).toBe('4 seconds');
  });
});
