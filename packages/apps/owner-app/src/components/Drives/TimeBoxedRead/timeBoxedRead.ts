import { t } from '@homebase-id/common-app';
import {
  DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS,
  DrivePermissionType,
  TEMPORAL_READ_MAX_AGE_ATTRIBUTE,
} from '@homebase-id/js-lib/core';
import { DriveGrant } from '@homebase-id/js-lib/network';

// The drive's ceiling as the server's long.TryParse takes it, above zero; anything else is the default there too
const ceilingSeconds = (value: string | undefined) => {
  const seconds = /^\s*\+?\d+\s*$/.test(value ?? '') ? Number(value) : NaN;
  return Number.isSafeInteger(seconds) && seconds > 0
    ? seconds
    : DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS;
};

/**
 * The server's window (TemporalReadPolicy): the drive's ceiling, narrowed by the widest time-boxed grant's own.  A grant
 * with Read too isn't time-boxed: the server doesn't clamp it.
 */
export const timeBoxedReadSeconds = (
  attributes: Record<string, string> | null | undefined,
  grantsOnDrive: DriveGrant[]
) => {
  const timeBoxed = grantsOnDrive
    .map((grant) => grant.permissionedDrive)
    .filter(
      (grant) =>
        grant.permission.includes(DrivePermissionType.ConditionalTemporalRead) &&
        !grant.permission.includes(DrivePermissionType.Read)
    );
  if (!timeBoxed.length) return undefined;

  const widestGrant = Math.max(
    ...timeBoxed.map(
      (grant) => grant.temporalReadWindowSeconds ?? DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS
    )
  );
  return Math.min(ceilingSeconds(attributes?.[TEMPORAL_READ_MAX_AGE_ATTRIBUTE]), widestGrant);
};

const UNITS: [seconds: number, one: string, many: string][] = [
  [24 * 60 * 60, 'day', 'days'],
  [60 * 60, 'hour', 'hours'],
  [60, 'minute', 'minutes'],
  [1, 'second', 'seconds'],
];

/** 604800 is "7 days", 5400 is "90 minutes". */
export const timeBoxedReadLabel = (seconds: number) => {
  // The last unit, 1, divides every whole number of seconds
  const [unit, one, many] = UNITS.find(([unit]) => seconds % unit === 0)!;
  const count = seconds / unit;
  return `${count} ${t(count === 1 ? one : many)}`;
};
