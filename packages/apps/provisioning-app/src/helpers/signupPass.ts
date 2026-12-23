import axios, { AxiosError } from 'axios';

const root = '/api/registration/v1';
const STORAGE_KEY = 'signup-pass';

export type SignupRefusal = 'busy' | 'later' | 'unavailable';

export const REFUSALS: Record<SignupRefusal, { title: string; text: string }> = {
  busy: {
    title: 'We’re busy right now',
    text: 'A lot of people are signing up. Please try again later.',
  },
  later: {
    title: 'Please try again later',
    text: 'There have been several sign-ups from your connection already.',
  },
  unavailable: {
    title: 'Sign-up isn’t available right now',
    text: 'Please try again in a few minutes.',
  },
};

type SignupPass = { answer: 'pass' | SignupRefusal; passId?: string | null };
type HeldPass = { domain: string; passId: string };

export class SignupRefusedError extends Error {
  constructor(public readonly refusal: SignupRefusal) {
    super(refusal);
  }
}

// In localStorage because setting up the DNS of an own domain can take days
const heldPass = (): HeldPass | null => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
};

const heldPassFor = (domain: string) => {
  const held = heldPass();
  return held?.domain === domain ? held.passId : undefined;
};

export const forgetSignupPass = () => window.localStorage.removeItem(STORAGE_KEY);

const headersFor = (passId?: string | null): Record<string, string> =>
  passId ? { 'Signup-Pass': passId } : {};

export const checkSignup = async (): Promise<SignupPass['answer']> => {
  try {
    const response = await axios.get<SignupPass>(`${root}/registration/check-signup`, {
      headers: headersFor(heldPass()?.passId),
    });
    return response.data.answer;
  } catch (error) {
    // A server from before the sign-up guard limits nothing
    if (error instanceof AxiosError && error.response?.status === 404) return 'pass';
    return 'unavailable';
  }
};

// A pass that is still good for the name is kept, and counts nothing
export const requestSignupPass = async (
  domain: string,
  invitationCode: string | null
): Promise<string | undefined> => {
  let pass: SignupPass;
  try {
    const response = await axios.post<SignupPass>(
      `${root}/registration/request-signup-pass/${domain}`,
      undefined,
      {
        headers: headersFor(heldPassFor(domain)),
        params: invitationCode ? { 'invitation-code': invitationCode } : undefined,
      }
    );
    pass = response.data;
  } catch (error) {
    if (error instanceof AxiosError && error.response?.status === 404) return undefined;
    throw error;
  }

  if (pass.answer !== 'pass') throw new SignupRefusedError(pass.answer);
  if (!pass.passId) return undefined;

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ domain, passId: pass.passId }));
  return pass.passId;
};

const isPassNotValid = (error: unknown) =>
  error instanceof AxiosError && error.response?.data?.errorCode === 'signupPassNotValid';

// A pass can expire along the way. The new one is for the same name: once its DNS
// is made, a managed name no longer counts as available, to its own visitor either.
export const withSignupPass = async <T>(
  domain: string,
  invitationCode: string | null,
  create: (headers: Record<string, string>) => Promise<T>
): Promise<T> => {
  const passId = heldPassFor(domain) ?? (await requestSignupPass(domain, invitationCode));
  try {
    return await create(headersFor(passId));
  } catch (error) {
    if (!isPassNotValid(error)) throw error;
    return await create(headersFor(await requestSignupPass(domain, invitationCode)));
  }
};
