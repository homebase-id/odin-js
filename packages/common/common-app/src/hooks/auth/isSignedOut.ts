import { ApiType, DotYouClient } from '@homebase-id/js-lib/core';

/** A visitor of the public website whom nobody knows: the server answers them what is public, and nothing else */
export const isSignedOut = (dotYouClient: DotYouClient) =>
  dotYouClient.getType() === ApiType.Guest && !dotYouClient.isAuthenticated();
