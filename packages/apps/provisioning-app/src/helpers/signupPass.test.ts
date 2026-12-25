import axios, { AxiosError, AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkSignup,
  forgetSignupPass,
  requestSignupPass,
  SignupRefusedError,
  withSignupPass,
} from './signupPass';

const failure = (status: number, data: unknown = {}) =>
  new AxiosError('failed', undefined, undefined, undefined, { status, data } as AxiosResponse);

const passSentTo = (call: unknown[]) =>
  (call[2] as { headers: Record<string, string> }).headers['Signup-Pass'];

describe('signupPass', () => {
  const post = vi.spyOn(axios, 'post');
  const get = vi.spyOn(axios, 'get');

  beforeEach(() => {
    post.mockReset();
    get.mockReset();
    const items = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
        removeItem: (key: string) => items.delete(key),
      },
    });
  });

  it('gets one pass for a name and uses it for every call', async () => {
    post.mockResolvedValue({ data: { answer: 'pass', passId: 'p1' } });
    const create = vi.fn().mockResolvedValue('made');

    expect(await withSignupPass('sam.id.pub', 'CODE', create)).toBe('made');
    await withSignupPass('sam.id.pub', 'CODE', create);

    expect(post).toHaveBeenCalledTimes(1);
    expect(create.mock.calls).toEqual([[{ 'Signup-Pass': 'p1' }], [{ 'Signup-Pass': 'p1' }]]);
  });

  it('does not send the pass of another name', async () => {
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: 'p1' } });
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: 'p2' } });
    await requestSignupPass('sam.id.pub', null);
    const create = vi.fn();
    await withSignupPass('pippin.id.pub', null, create);

    expect(passSentTo(post.mock.calls[1])).toBeUndefined();
    expect(create).toHaveBeenCalledWith({ 'Signup-Pass': 'p2' });
  });

  it('replaces a pass that is no longer good, once, for the same name', async () => {
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: 'p1' } });
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: 'p2' } });
    const notValid = failure(400, { errorCode: 'signupPassNotValid' });
    const create = vi.fn().mockRejectedValue(notValid);

    await expect(withSignupPass('sam.id.pub', null, create)).rejects.toBe(notValid);

    expect(create.mock.calls).toEqual([[{ 'Signup-Pass': 'p1' }], [{ 'Signup-Pass': 'p2' }]]);
    expect(post.mock.calls[1][0]).toContain('/request-signup-pass/sam.id.pub');
  });

  it('does not repeat a call that failed for another reason', async () => {
    post.mockResolvedValue({ data: { answer: 'pass', passId: 'p1' } });
    const create = vi.fn().mockRejectedValue(failure(409));

    await expect(withSignupPass('sam.id.pub', null, create)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it.each(['busy', 'later', 'unavailable'])(
    'creates nothing when the answer is %s',
    async (answer) => {
      post.mockResolvedValue({ data: { answer, passId: null } });
      const create = vi.fn();

      await expect(withSignupPass('sam.id.pub', null, create)).rejects.toEqual(
        new SignupRefusedError(answer as 'busy')
      );
      expect(create).not.toHaveBeenCalled();
    }
  );

  it('goes on without a pass where there is no guard', async () => {
    const create = vi.fn();
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: null } });
    await withSignupPass('sam.id.pub', null, create);
    post.mockRejectedValueOnce(failure(404));
    await withSignupPass('sam.id.pub', null, create);
    expect(create.mock.calls).toEqual([[{}], [{}]]);
  });

  it('keeps the pass of each name, and shows the one that lasts longest', async () => {
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: 'own', expiresAt: 9000 } });
    post.mockResolvedValueOnce({ data: { answer: 'pass', passId: 'managed', expiresAt: 100 } });
    get.mockResolvedValue({ data: { answer: 'pass' } });
    await requestSignupPass('sam.example', null);
    await requestSignupPass('sam.id.pub', null);

    await checkSignup();
    forgetSignupPass('sam.id.pub');
    await checkSignup();
    forgetSignupPass('sam.example');
    await checkSignup();

    const sent = get.mock.calls.map(
      (call) => (call[1] as { headers: Record<string, string> }).headers['Signup-Pass']
    );
    expect(sent).toEqual(['own', 'own', undefined]);
  });

  it('says whether the form can be shown', async () => {
    get.mockRejectedValueOnce(failure(500));
    expect((await checkSignup()).answer).toBe('unavailable');
  });

  it('asks everything the page needs to open in one call', async () => {
    const check = { answer: 'pass', invitationCodeNeeded: false, takesInvitationCodes: true };
    get.mockResolvedValueOnce({ data: check });
    expect(await checkSignup()).toEqual(check);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('takes codes where an older server needs them (%s)', async (needed) => {
    get.mockRejectedValueOnce(failure(404)).mockResolvedValueOnce({ data: needed });
    expect(await checkSignup()).toEqual({
      answer: 'pass',
      invitationCodeNeeded: needed,
      takesInvitationCodes: needed,
    });
    get.mockRejectedValueOnce(failure(404)).mockRejectedValueOnce(failure(503));
    expect((await checkSignup()).answer).toBe('unavailable');
  });
});
