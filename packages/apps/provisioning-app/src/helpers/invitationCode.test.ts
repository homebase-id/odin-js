import axios, { AxiosError, AxiosResponse } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchInvitationCodeRules,
  isInvitationCodeAccepted,
  isValidInvitationCode,
} from './invitationCode';

const failure = (status: number) =>
  new AxiosError('failed', undefined, undefined, undefined, { status } as AxiosResponse);

const serverSays = (answers: Record<string, boolean | number>) =>
  vi.spyOn(axios, 'get').mockImplementation(async (url) => {
    const answer = answers[url.split('/registration/v1/registration/')[1]];
    if (typeof answer === 'number') throw failure(answer);
    return { data: answer };
  });

afterEach(() => vi.restoreAllMocks());

describe('fetchInvitationCodeRules', () => {
  it('knows a code that is taken but not needed', async () => {
    serverSays({ 'is-invitation-code-needed': false, 'takes-invitation-codes': true });
    expect(await fetchInvitationCodeRules()).toEqual({
      invitationCodeNeeded: false,
      takesInvitationCodes: true,
    });
  });

  it.each([true, false])('takes codes where an older server needs them (%s)', async (needed) => {
    serverSays({ 'is-invitation-code-needed': needed, 'takes-invitation-codes': 404 });
    expect(await fetchInvitationCodeRules()).toEqual({
      invitationCodeNeeded: needed,
      takesInvitationCodes: needed,
    });
  });

  it('does not take a failing server for one without codes', async () => {
    serverSays({ 'is-invitation-code-needed': false, 'takes-invitation-codes': 502 });
    await expect(fetchInvitationCodeRules()).rejects.toThrow();
  });
});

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
