import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConfiguration } from '../configuration/useConfiguration';
import { useCheckInvitationCode } from './useCheckInvitationCode';
import { InvitationCodeState, isInvitationCodeAccepted } from '../../helpers/invitationCode';

export type InvitationCodeFieldState = ReturnType<typeof useInvitationCodeField>;

// The invitation code of both sign-up flows. It lives in the query string, prefilled from ?invitation-code=,
// so a reload, a region redirect and going from one flow to the other keep what was typed.
export const useInvitationCodeField = () => {
  const { data: rules } = useConfiguration();
  const [searchParams, setSearchParams] = useSearchParams();

  const code = searchParams.get('invitation-code') ?? '';
  const setCode = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next) params.set('invitation-code', next);
    else params.delete('invitation-code');
    setSearchParams(params, { replace: true });
  };

  // Checked with the server as it is typed, debounced
  const trimmed = code.trim();
  const [debounced, setDebounced] = useState<string>(trimmed);
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(trimmed), 500);
    return () => clearTimeout(timeout);
  }, [trimmed]);

  const { data: isValid, status } = useCheckInvitationCode(
    debounced || undefined
  ).checkInvitationCode;

  const state = ((): InvitationCodeState => {
    if (!trimmed) return 'empty';
    if (debounced !== trimmed || status === 'pending') return 'checking';
    if (status === 'error') return 'unknown';
    return isValid ? 'valid' : 'invalid';
  })();

  return {
    code,
    setCode,
    state,
    isNeeded: rules?.invitationCodeNeeded === true,
    isShown: rules?.takesInvitationCodes === true,
    isAccepted: !rules || isInvitationCodeAccepted(rules, state),
  };
};
