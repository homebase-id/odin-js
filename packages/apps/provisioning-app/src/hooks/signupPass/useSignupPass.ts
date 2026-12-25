import { useMutation, useQuery } from '@tanstack/react-query';
import { checkSignup, requestSignupPass } from '../../helpers/signupPass';

export const CHECK_SIGNUP_KEY = ['check-signup'];

export const useCheckSignup = () =>
  useQuery({
    queryKey: CHECK_SIGNUP_KEY,
    queryFn: checkSignup,
    // Asked when the page opens and on "Try again"; never under a form being filled in
    staleTime: Infinity,
  });

export const useRequestSignupPass = () =>
  useMutation({
    mutationFn: ({ domain, invitationCode }: { domain: string; invitationCode: string | null }) =>
      requestSignupPass(domain, invitationCode),
  });
