import { QueryClient } from '@tanstack/react-query';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import { refreshInvitationCodeRules } from './useConfiguration';

const refused = (status: number) =>
  new AxiosError('failed', undefined, undefined, undefined, { status } as AxiosResponse);

const open = { answer: 'pass', invitationCodeNeeded: false, takesInvitationCodes: true };

afterEach(() => vi.restoreAllMocks());

it('hears that a code is needed when the server refuses, and otherwise asks nothing', async () => {
  const client = new QueryClient();
  client.setQueryData(['check-signup'], open);
  const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: true });

  await refreshInvitationCodeRules(client, refused(503));
  expect(get).not.toHaveBeenCalled();

  await refreshInvitationCodeRules(client, refused(400));
  expect(client.getQueryData(['check-signup'])).toEqual({ ...open, invitationCodeNeeded: true });
});

it('keeps what the page knew when the server cannot tell', async () => {
  const client = new QueryClient();
  client.setQueryData(['check-signup'], open);
  vi.spyOn(axios, 'get').mockRejectedValue(refused(503));

  await refreshInvitationCodeRules(client, refused(400));
  expect(client.getQueryData(['check-signup'])).toEqual(open);
});
