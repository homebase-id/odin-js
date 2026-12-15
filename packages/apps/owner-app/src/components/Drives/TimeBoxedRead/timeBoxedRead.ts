import { t } from '@homebase-id/common-app';
import {
  DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS,
  DrivePermissionType,
  TEMPORAL_READ_MAX_AGE_ATTRIBUTE,
} from '@homebase-id/js-lib/core';
import { DriveGrant } from '@homebase-id/js-lib/network';

const LONG_MAX = BigInt('9223372036854775807');

// As the server's long.TryParse takes it (its whitespace, up to a long's maximum), above zero; else its default
const ceilingSeconds = (value: string | undefined) => {
  const digits = /^[ \t\n\v\f\r]*\+?(\d+)[ \t\n\v\f\r]*$/.exec(value ?? '')?.[1];
  const seconds = digits && BigInt(digits) <= LONG_MAX ? Number(digits) : 0;
  return seconds > 0 ? seconds : DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS;
};

// How far a circle's time-boxed read reaches (TemporalReadPolicy); a circle whose members also read isn't time-boxed.
// Per circle: a person in a reading circle too reads unclamped, which only their memberships could tell
export const timeBoxedReadSeconds = (
  attributes: Record<string, string> | null | undefined,
  grantsPerCircle: DriveGrant[][]
) => {
  const windows = grantsPerCircle
    .map((grants) => grants.map((grant) => grant.permissionedDrive))
    .filter(
      (grants) => !grants.some((grant) => grant.permission.includes(DrivePermissionType.Read))
    )
    .flatMap((grants) =>
      grants
        .filter((grant) => grant.permission.includes(DrivePermissionType.ConditionalTemporalRead))
        .map((grant) => grant.temporalReadWindowSeconds ?? DEFAULT_TEMPORAL_READ_MAX_AGE_SECONDS)
    );
  if (!windows.length) return undefined;

  const seconds = Math.min(
    ceilingSeconds(attributes?.[TEMPORAL_READ_MAX_AGE_ATTRIBUTE]),
    Math.max(...windows)
  );
  return seconds > 0 ? seconds : undefined; // a window of none reads nothing
};

const UNITS: [seconds: number, one: string, many: string][] = [
  [24 * 60 * 60, 'day', 'days'],
  [60 * 60, 'hour', 'hours'],
  [60, 'minute', 'minutes'],
  [1, 'second', 'seconds'],
];

export const timeBoxedReadLabel = (seconds: number) => {
  // The last unit, 1, divides every whole number of seconds
  const [unit, one, many] = UNITS.find(([unit]) => seconds % unit === 0)!;
  const count = seconds / unit;
  return `${count} ${t(count === 1 ? one : many)}`;
};
