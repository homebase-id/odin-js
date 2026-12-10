import { describe, expect, it, vi } from 'vitest';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ t: (text: string) => text }));

import { DrivePermissionType } from '@homebase-id/js-lib/core';
import { DriveGrant } from '@homebase-id/js-lib/network';
import { timeBoxedReadLabel, timeBoxedReadSeconds } from './timeBoxedRead';

const WEEK = 7 * 24 * 60 * 60;

const grant = (...permission: DrivePermissionType[]): DriveGrant => ({
  permissionedDrive: { drive: { alias: 'a', type: 't' }, permission },
});

const timeBoxed = (temporalReadWindowSeconds?: number): DriveGrant => ({
  permissionedDrive: {
    drive: { alias: 'a', type: 't' },
    permission: [DrivePermissionType.ConditionalTemporalRead],
    temporalReadWindowSeconds,
  },
});

describe('timeBoxedReadSeconds', () => {
  it('is nothing while no grant on the drive allows a time-boxed read', () => {
    expect(timeBoxedReadSeconds(undefined, [])).toBeUndefined();
    expect(
      timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '3600' }, [
        [grant(DrivePermissionType.Read)],
      ])
    ).toBeUndefined();
  });

  it("is the drive's own window", () => {
    expect(
      timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '3600' }, [
        [grant(DrivePermissionType.ConditionalTemporalRead)],
      ])
    ).toBe(3600);
  });

  it("is the server's 7 days where the drive states none, or one the server's long.TryParse refuses", () => {
    const grants = [[timeBoxed()]];
    expect(timeBoxedReadSeconds(undefined, grants)).toBe(WEEK);
    for (const ignored of ['0', '-5', 'soon', '1e3', '3600.0', '0x10', '99999999999999999999']) {
      expect(timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: ignored }, grants)).toBe(WEEK);
    }
    expect(timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: ' 3600 ' }, grants)).toBe(3600);
    expect(timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '\u00A03600' }, grants)).toBe(WEEK);
    // A long above 2^53 is a ceiling there, so the grant's window applies
    expect(
      timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '9007199254740993' }, [
        [timeBoxed(30 * 86400)],
      ])
    ).toBe(30 * 86400);
  });

  it('is nothing where a grant reads no time at all', () => {
    expect(timeBoxedReadSeconds(undefined, [[timeBoxed(-3600)]])).toBeUndefined();
    expect(timeBoxedReadSeconds(undefined, [[timeBoxed(0)]])).toBeUndefined();
  });

  it("is narrowed by the widest time-boxed grant's own window", () => {
    expect(timeBoxedReadSeconds(undefined, [[timeBoxed(3600)]])).toBe(3600);
    expect(timeBoxedReadSeconds(undefined, [[timeBoxed(3600)], [timeBoxed(7200)]])).toBe(7200);
    expect(timeBoxedReadSeconds({ temporalReadMaxAgeSeconds: '600' }, [[timeBoxed(3600)]])).toBe(
      600
    );
  });

  it('leaves out members who also read, through the same grant or another of theirs: the server clamps nothing', () => {
    expect(
      timeBoxedReadSeconds(undefined, [
        [grant(DrivePermissionType.Read, DrivePermissionType.ConditionalTemporalRead)],
      ])
    ).toBeUndefined();
    expect(
      timeBoxedReadSeconds(undefined, [[timeBoxed(), grant(DrivePermissionType.Read)]])
    ).toBeUndefined();
    expect(
      timeBoxedReadSeconds(undefined, [
        [timeBoxed(), grant(DrivePermissionType.Read)],
        [timeBoxed(3600)],
      ])
    ).toBe(3600);
  });
});

describe('timeBoxedReadLabel', () => {
  it('says the window in the largest unit that divides it', () => {
    expect(timeBoxedReadLabel(WEEK)).toBe('7 days');
    expect(timeBoxedReadLabel(24 * 60 * 60)).toBe('1 day');
    expect(timeBoxedReadLabel(5400)).toBe('90 minutes');
    expect(timeBoxedReadLabel(4)).toBe('4 seconds');
  });
});
