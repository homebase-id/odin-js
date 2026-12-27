import { config } from '../../app/config';
import { t } from '../../helpers/i18n/dictionary';
import { REFUSALS, SignupRefusal } from '../../helpers/signupPass';
import ActionButton from '../ui/Buttons/ActionButton';

interface Props {
  refusal: SignupRefusal;
  isChecking: boolean;
  onRetry: () => void;
}

const SignupRefused = ({ refusal, isChecking, onRetry }: Props) => (
  <section className="flex flex-grow flex-col">
    <div className="container mx-auto flex h-full min-h-full flex-grow flex-col px-5">
      <div className="mx-auto mt-20 min-h-[20rem] w-full max-w-lg text-center">
        <h1 className="mb-10 text-4xl">
          {config.brandName} | {t('Signup')}
        </h1>
        <div role="status" className="my-7 border-y border-outline-variant py-6">
          <p className="text-2xl">{t(REFUSALS[refusal].title)}</p>
          <p className="mt-2 text-muted-foreground">{t(REFUSALS[refusal].text)}</p>
        </div>
        <ActionButton
          className="mx-auto justify-center"
          onClick={onRetry}
          state={isChecking ? 'loading' : undefined}
        >
          {t('Try again')}
        </ActionButton>
      </div>
    </div>
  </section>
);

export default SignupRefused;
