import { expect, test } from 'vitest';
import {
  getAppPermissionFromNumber,
  getDrivePermissionFromString,
  getPermissionKeyName,
  getPermissionNumberFromDrivePermission,
} from './PermissionHelpers';
import { DrivePermissionType } from '../core/DriveData/Drive/DriveTypes';
import { AppPermissionType } from '../network/permission/PermissionTypes';

test('Get read write permissions', () => {
  // Individual permissions
  expect(getDrivePermissionFromString('read')).toEqual([DrivePermissionType.Read]);
  expect(getDrivePermissionFromString('write')).toEqual([DrivePermissionType.Write]);
  expect(getDrivePermissionFromString('comment')).toEqual([DrivePermissionType.Comment]);
  expect(getDrivePermissionFromString('react')).toEqual([DrivePermissionType.React]);

  // Multi permissions
  expect(getDrivePermissionFromString('read,write,comment, react')).toEqual([
    DrivePermissionType.Read,
    DrivePermissionType.Write,
    DrivePermissionType.Comment,
    DrivePermissionType.React,
  ]);

  // Complex permissions
  expect(getDrivePermissionFromString('writereactionsandcomments')).toEqual([
    DrivePermissionType.React,
    DrivePermissionType.Comment,
  ]);
  expect(getDrivePermissionFromString('readwrite')).toEqual([
    DrivePermissionType.Read,
    DrivePermissionType.Write,
    DrivePermissionType.React,
    DrivePermissionType.Comment,
  ]);
  expect(getDrivePermissionFromString('all')).toEqual([
    DrivePermissionType.Read,
    DrivePermissionType.Write,
    DrivePermissionType.React,
    DrivePermissionType.Comment,
  ]);
});

test('A name it does not know is nothing, an inherited one included', () => {
  expect(getDrivePermissionFromString('constructor')).toEqual([]);
  expect(getDrivePermissionFromString('read, tostring')).toEqual([DrivePermissionType.Read]);
});

test('A time-boxed read is read as one, alone or with others', () => {
  // Unread, a circle edit would save the grant as 0
  expect(getDrivePermissionFromString('conditionalTemporalRead')).toEqual([
    DrivePermissionType.ConditionalTemporalRead,
  ]);
  expect(getDrivePermissionFromString('read, conditionalTemporalRead')).toEqual([
    DrivePermissionType.Read,
    DrivePermissionType.ConditionalTemporalRead,
  ]);
  expect(
    getPermissionNumberFromDrivePermission({
      drive: { alias: 'a', type: 't' },
      permission: getDrivePermissionFromString('conditionalTemporalRead'),
    }).permission
  ).toBe(16);
});

test('Drive permission flags combine into one number', () => {
  const drive = { alias: 'a', type: 't' };
  const toNumber = (permission: number[]) =>
    getPermissionNumberFromDrivePermission({ drive, permission }).permission;

  expect(toNumber([DrivePermissionType.Read, DrivePermissionType.Write])).toBe(3);
  // Overlapping flags, as getUniqueDrivesWithHighestPermission's unions can hold them.
  expect(toNumber([3, DrivePermissionType.Read])).toBe(3);
  expect(toNumber([])).toBe(0);
});

test('The permission to sign documents is 1010, named where an app asks for it and where a grant is shown', () => {
  expect(AppPermissionType.SignDocuments).toBe(1010);
  expect(getAppPermissionFromNumber(1010)).toBe('SignDocuments');
  expect(getPermissionKeyName(1010)).toBe('SignDocuments');
});
