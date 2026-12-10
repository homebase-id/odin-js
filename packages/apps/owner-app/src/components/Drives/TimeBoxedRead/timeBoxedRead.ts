import { t } from '@homebase-id/common-app';
import {
  DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS,
  DrivePermissionType,
  TEMPORAL_READ_MAX_AGE_ATTRIBUTE,
} from '@homebase-id/js-lib/core';
import { DriveGrant } from '@homebase-id/js-lib/network';

/**
 * How far back a time-boxed (emergency) read reaches on a drive, in seconds, when one of its grants allows one, and
 * undefined when none does: the drive's own attribute, read as the server reads it, else the server's default.
 */
export const timeBoxedReadSeconds = (
  attributes: Record<string, string> | null | undefined,
  grantsOnDrive: DriveGrant[]
) => {
  if (
    !grantsOnDrive.some((grant) =>
      grant.permissionedDrive.permission.includes(DrivePermissionType.ConditionalTemporalRead)
    )
  )
    return undefined;

  const own = Number(attributes?.[TEMPORAL_READ_MAX_AGE_ATTRIBUTE]);
  return Number.isInteger(own) && own > 0 ? own : DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS;
};

const UNITS: [seconds: number, one: string, many: string][] = [
  [24 * 60 * 60, 'day', 'days'],
  [60 * 60, 'hour', 'hours'],
  [60, 'minute', 'minutes'],
  [1, 'second', 'seconds'],
];

/** A window in the largest unit that divides it: 604800 is "7 days", 5400 is "90 minutes". */
export const timeBoxedReadLabel = (seconds: number) => {
  const [unit, one, many] = UNITS.find(([unit]) => seconds % unit === 0) ?? UNITS[UNITS.length - 1];
  const count = seconds / unit;
  return `${count} ${t(count === 1 ? one : many)}`;
};
