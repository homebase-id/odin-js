import { QueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { isInvitationCodeNeeded } from '../../helpers/invitationCode';
import { SignupCheck } from '../../helpers/signupPass';
import { CHECK_SIGNUP_KEY, useCheckSignup } from '../signupPass/useSignupPass';

// Whether a code is needed and can be entered: part of the one check when the page opens
export const useConfiguration = () => useCheckSignup();

// An admin can change whether a code is needed under an open page, and someone else can use a code up. Either way
// the server refuses the next call, so that is when to ask again. Not the whole check, whose answer could take the
// form away from someone in the middle of it.
export const refreshInvitationCodeRules = async (queryClient: QueryClient, error: unknown) => {
  if (!(error instanceof AxiosError) || error.response?.status !== 400) return;

  queryClient.invalidateQueries({ queryKey: ['invitation-code'] });
  try {
    const invitationCodeNeeded = await isInvitationCodeNeeded();
    queryClient.setQueryData<SignupCheck>(
      CHECK_SIGNUP_KEY,
      (check) => check && { ...check, invitationCodeNeeded }
    );
  } catch {
    // The server cannot tell now: keep what the page knew
  }
};
