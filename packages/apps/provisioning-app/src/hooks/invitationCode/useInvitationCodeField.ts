import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConfiguration } from '../configuration/useConfiguration';
import { useCheckInvitationCode } from './useCheckInvitationCode';
import { InvitationCodeState, isInvitationCodeAccepted } from '../../helpers/invitationCode';

const PARAM = 'invitation-code';

export type InvitationCodeFieldState = ReturnType<typeof useInvitationCodeField>;

// The invitation code of both sign-up flows. It lives in the query string, prefilled from ?invitation-code=,
// so a reload, a region redirect and going from one flow to the other keep what was typed.
export const useInvitationCodeField = () => {
  const { data: rules } = useConfiguration();
  const [searchParams, setSearchParams] = useSearchParams();
  const kept = searchParams.get(PARAM)?.trim() ?? '';

  // Typed here and kept there a moment later: the router updates too late for a text field, which makes the
  // caret jump
  const [typed, setTyped] = useState(kept);
  const trimmed = typed.trim();

  const keep = (code: string) => {
    // Not from searchParams, which can be older than what the page has put there since
    const params = new URLSearchParams(window.location.search);
    if ((params.get(PARAM) ?? '') === code) return;
    if (code) params.set(PARAM, code);
    else params.delete(PARAM);
    setSearchParams(params, { replace: true });
  };

  useEffect(() => {
    const timeout = setTimeout(() => keep(trimmed), 500);
    return () => clearTimeout(timeout);
  }, [trimmed]);

  const {
    data: isValid,
    status,
    isFetching,
    refetch,
  } = useCheckInvitationCode(kept || undefined).checkInvitationCode;

  const state = ((): InvitationCodeState => {
    // Until it is kept, the page would sign up with the previous one
    if (kept !== trimmed) return 'checking';
    if (!trimmed) return 'empty';
    if (status === 'pending' || (status === 'error' && isFetching)) return 'checking';
    if (status === 'error') return 'unknown';
    return isValid ? 'valid' : 'invalid';
  })();

  return {
    code: typed,
    setCode: (next: string) => {
      setTyped(next);
      if (!next.trim()) keep('');
    },
    // Leaving the field is often a click that goes elsewhere with the query string
    onBlur: () => keep(trimmed),
    checkAgain: () => refetch(),
    state,
    isNeeded: rules?.invitationCodeNeeded === true,
    isShown: rules?.takesInvitationCodes === true,
    isAccepted: !!rules && isInvitationCodeAccepted(rules, state),
  };
};
