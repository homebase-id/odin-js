import { Input, Label } from '@homebase-id/common-app';
import { t } from '../../helpers/i18n/dictionary';
import { InvitationCodeFieldState } from '../../hooks/invitationCode/useInvitationCodeField';
import { StatusLine, StatusTone } from '../ui/StatusLine/StatusLine';

// Nothing on a host without invitation codes
export const InvitationCodeField = ({ field }: { field: InvitationCodeFieldState }) => {
  const { code, setCode, onBlur, checkAgain, state, isNeeded, isShown } = field;
  if (!isShown) return null;

  const status = ((): { tone: StatusTone; text: string } => {
    switch (state) {
      case 'empty':
        return {
          tone: 'idle',
          text: isNeeded
            ? t('Enter the code from your invitation')
            : t('No code? Leave this empty'),
        };
      case 'checking':
        return { tone: 'checking', text: t('Checking your invitation code …') };
      case 'valid':
        return { tone: 'ok', text: t('Invitation code accepted') };
      case 'unknown':
        return { tone: 'bad', text: t(`Couldn't check that code`) };
      case 'invalid':
        return {
          tone: 'bad',
          text: isNeeded
            ? t(`That code isn't valid (anymore)`)
            : t(`That code isn't valid (anymore). You can leave this empty`),
        };
    }
  })();

  return (
    <div className="mb-8">
      <Label htmlFor="invitationCode">
        {isNeeded ? t('Your invitation code') : t('Invitation code (optional)')}
      </Label>
      <Input
        id="invitationCode"
        name="invitation-code"
        required={isNeeded}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={code}
        placeholder="K7QX-M2PD-9FHW"
        onChange={(e) => setCode(e.target.value)}
        onBlur={onBlur}
      />
      <StatusLine tone={status.tone} className="min-h-[1.5rem]">
        {status.text}
        {state === 'unknown' ? (
          <button type="button" className="underline" onClick={checkAgain}>
            {t('Try again')}
          </button>
        ) : null}
      </StatusLine>
    </div>
  );
};
