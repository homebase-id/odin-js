import { expect, test } from 'vitest';
import { getPermissionKeyName } from '@homebase-id/js-lib/helpers';
import { AppPermissionType } from '@homebase-id/js-lib/network';
import { t } from './dictionary';

test('the permission to sign documents reads as what it lets the app do, at consent and on the app page', () => {
  const text = 'This app can sign documents as you';

  // PermissionView names a granted key through getPermissionKeyName; the app page's selector through AppPermissionType
  expect(t(getPermissionKeyName(1010))).toBe(text);
  expect(t(AppPermissionType[1010])).toBe(text);
});
