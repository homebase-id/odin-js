import { ApiType, DotYouClient } from '@homebase-id/js-lib/core';

/** Whether the cookie a visitor sent signs them in */
export const PUBLIC_TOKEN_QUERY_KEY = ['verify-public-token'];

/** A visitor of the public website whom nobody knows: the server answers them what is public, and nothing else */
export const isSignedOut = (dotYouClient: DotYouClient) =>
  dotYouClient.getType() === ApiType.Guest && !dotYouClient.isAuthenticated();

/** Whether a file is another identity's, which this identity's server asks for only for its owner and their apps */
export const isOutOfReach = (dotYouClient: DotYouClient, odinId?: string) =>
  isSignedOut(dotYouClient) && !!odinId && odinId !== dotYouClient.getHostIdentity();
