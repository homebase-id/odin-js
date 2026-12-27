/* eslint-disable @typescript-eslint/no-explicit-any */
import { AxiosError } from 'axios';
import { t } from '../../helpers/i18n/dictionary';
import ActionButton from '../ui/Buttons/ActionButton';
import { Alert } from '@homebase-id/common-app';
import { REFUSALS, SignupRefusedError } from '../../helpers/signupPass';

// The button that caused it can be a screen below, on a phone
const scrollIntoView = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: 'nearest' });

export const AlertError = ({ error, doRetry }: { error?: unknown; doRetry?: () => void }) => {
  if (!error) return null;

  const refusal = error instanceof SignupRefusedError ? REFUSALS[error.refusal] : null;

  return (
    <div ref={scrollIntoView}>
      <Alert
        title={t(refusal?.title ?? 'Something went wrong')}
        type={refusal ? 'warning' : 'critical'}
        className="my-5"
      >
        <div className="flex flex-row justify-between gap-2">
          {refusal
            ? t(refusal.text)
            : error instanceof AxiosError
              ? (error.response?.data as any)?.title
              : t('Unexpected error')}

          {doRetry ? (
            <ActionButton onClick={doRetry} className="ml-2">
              {t('Try again')}
            </ActionButton>
          ) : null}
        </div>
      </Alert>
    </div>
  );
};
