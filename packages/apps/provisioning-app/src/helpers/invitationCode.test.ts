import axios, { AxiosError, AxiosResponse } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInvitationCodeAccepted, isValidInvitationCode } from './invitationCode';

const failure = (status: number) =>
  new AxiosError('failed', undefined, undefined, undefined, { status } as AxiosResponse);

const serverSays = (answers: Record<string, boolean | number>) =>
  vi.spyOn(axios, 'get').mockImplementation(async (url) => {
    const answer = answers[url.split('/registration/v1/registration/')[1]];
    if (typeof answer === 'number') throw failure(answer);
    return { data: answer };
  });

afterEach(() => vi.restoreAllMocks());

describe('isValidInvitationCode', () => {
  it('tells a wrong code from a server that cannot say', async () => {
    serverSays({ 'is-valid-invitation-code/A%2FB': 404, 'is-valid-invitation-code/DOWN': 503 });
    expect(await isValidInvitationCode('A/B')).toBe(false);
    await expect(isValidInvitationCode('DOWN')).rejects.toThrow();
    expect(await isValidInvitationCode('GOOD')).toBe(true);
  });
});

describe('isInvitationCodeAccepted', () => {
  const optional = { invitationCodeNeeded: false, takesInvitationCodes: true };
  const needed = { invitationCodeNeeded: true, takesInvitationCodes: true };
  const none = { invitationCodeNeeded: false, takesInvitationCodes: false };

  it('lets an optional code be left out, but not be wrong', () => {
    expect(isInvitationCodeAccepted(optional, 'empty')).toBe(true);
    expect(isInvitationCodeAccepted(needed, 'empty')).toBe(false);
    expect(isInvitationCodeAccepted(none, 'empty')).toBe(true);
    for (const rules of [optional, needed]) {
      expect(isInvitationCodeAccepted(rules, 'valid')).toBe(true);
      for (const state of ['checking', 'invalid', 'unknown'] as const)
        expect(isInvitationCodeAccepted(rules, state)).toBe(false);
    }
  });
});
