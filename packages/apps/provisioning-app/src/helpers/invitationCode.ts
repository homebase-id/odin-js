import axios, { AxiosError } from 'axios';

const root = '/api/registration/v1/registration';

export type InvitationCodeRules = {
  // Signing up takes a code. An admin can turn this on and off while the page is open
  invitationCodeNeeded: boolean;
  // A code can be entered, needed or not
  takesInvitationCodes: boolean;
};

const isNotFound = (error: unknown) =>
  error instanceof AxiosError && error.response?.status === 404;

export const fetchInvitationCodeRules = async (): Promise<InvitationCodeRules> => {
  const [invitationCodeNeeded, takesInvitationCodes] = await Promise.all([
    axios.get<boolean>(`${root}/is-invitation-code-needed`).then((response) => response.data),
    axios
      .get<boolean>(`${root}/takes-invitation-codes`)
      .then((response) => response.data)
      .catch((error) => {
        // A server from before codes could be optional takes them only where it needs them
        if (isNotFound(error)) return false;
        throw error;
      }),
  ]);

  return {
    invitationCodeNeeded,
    takesInvitationCodes: takesInvitationCodes || invitationCodeNeeded,
  };
};

// Throws when the server cannot tell: a good code is not called a bad one
export const isValidInvitationCode = async (code: string): Promise<boolean> => {
  try {
    await axios.get(`${root}/is-valid-invitation-code/${encodeURIComponent(code)}`);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
};

export type InvitationCodeState = 'empty' | 'checking' | 'valid' | 'invalid' | 'unknown';

// An optional code can be left out, but not be wrong
export const isInvitationCodeAccepted = (
  { invitationCodeNeeded, takesInvitationCodes }: InvitationCodeRules,
  state: InvitationCodeState
) => !takesInvitationCodes || state === 'valid' || (state === 'empty' && !invitationCodeNeeded);
