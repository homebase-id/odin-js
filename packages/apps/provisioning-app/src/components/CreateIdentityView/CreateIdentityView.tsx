import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { t } from '../../helpers/i18n/dictionary';
import ActionLink from '../ui/Buttons/ActionLink';
import {
  useCanConnectToDomain,
  useCreateIdentity,
  useDomainHasValidCertificate,
} from '../../hooks/commonDomain/commonDomain';
import { Alert } from '@homebase-id/common-app';
import { Arrow, Check, Loader, Shield } from '@homebase-id/common-app/icons';
import { config } from '../../app/config';
import { AlertError } from '../ErrorAlert/ErrorAlert';
import { Card, CardRow } from '../ui/Card/Card';
import { StatusLine } from '../ui/StatusLine/StatusLine';
import { useConfiguration } from '../../hooks/configuration/useConfiguration';
import { useInvitationCodeField } from '../../hooks/invitationCode/useInvitationCodeField';
import { InvitationCodeField } from '../InvitationCodeField/InvitationCodeField';
import { AxiosError } from 'axios';
import { Region } from '../../helpers/region';

interface Props {
  domain: string;
  email: string;
  planId: string;
  invitationCode: string | null;
  // Null when detection came up empty and no region was picked
  region?: Region | null;
}

const CreateIdentityView = ({ domain, email, planId, invitationCode, region }: Props) => {
  const [searchParams] = useSearchParams();
  const { data: canConnectToPort80 } = useCanConnectToDomain(domain, 80).fetchCanConnectToDomain;
  const { data: canConnectToPort443 } = useCanConnectToDomain(domain, 443).fetchCanConnectToDomain;

  const {
    mutate: createIdentity,
    data: firstRunToken,
    status: createIdentityStatus,
    error: createIdentityError,
  } = useCreateIdentity().createIdentity;

  const {
    fetchDomainHasValidCertificate: { data: domainHasValidCertificate },
  } = useDomainHasValidCertificate(domain, createIdentityStatus !== 'idle');

  // A code can stop being good, or start being needed, while the domain comes online. They can enter one here:
  // the name is theirs already, so starting over would not get it
  const invitationCodeField = useInvitationCodeField();
  const { refetch: refetchConfiguration } = useConfiguration();
  const isRefused =
    createIdentityError instanceof AxiosError && createIdentityError.response?.status === 400;
  useEffect(() => {
    if (!isRefused) return;
    refetchConfiguration();
    invitationCodeField.checkAgain();
  }, [isRefused]);

  const doCreateIdentity = () => createIdentity({ domain, email, planId, invitationCode, region });
  const canProvision = canConnectToPort80 && canConnectToPort443;
  const isDone = canProvision && !!firstRunToken;

  // Signup can be launched by an app (the mobile clients open this page in a browser). It rides
  // along to the owner console, which is what hands the user back once setup actually finishes —
  // at this point the identity has no password and no drives yet, so it can't be logged into.
  const returnUrl = searchParams.get('returnUrl');
  const firstRunUrl =
    `https://${domain}/owner/firstrun?frt=${firstRunToken}` +
    (returnUrl ? `&returnUrl=${encodeURIComponent(returnUrl)}` : '');

  useEffect(() => {
    if (canProvision && createIdentityStatus === 'idle') doCreateIdentity();
  }, [canConnectToPort80, canConnectToPort443]);

  const steps = [
    { label: t('Domain accepting connections on port 80'), isDone: !!canConnectToPort80 },
    { label: t('Domain accepting connections on port 443'), isDone: !!canConnectToPort443 },
    { label: t('Valid certificate issued'), isDone: !!domainHasValidCertificate },
    { label: t('Identity created'), isDone: !!firstRunToken },
  ];

  const activeIndex = steps.findIndex((step) => !step.isDone);

  const summarizedState = !canConnectToPort80
    ? t('Waiting for your domain to come online')
    : !canConnectToPort443
      ? t('Waiting for a secure connection')
      : !domainHasValidCertificate
        ? t('Issuing your certificate — this can take a while')
        : t('Creating your identity');

  return (
    <div className="mx-auto w-full max-w-xl">
      <AlertError error={createIdentityError} doRetry={doCreateIdentity} />
      {isRefused ? <InvitationCodeField field={invitationCodeField} /> : null}

      <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {isDone ? t('Your identity is live') : t(`We're building`)}
      </p>
      <p className="mt-1 break-all font-mono text-2xl font-semibold">{domain}</p>

      {isDone ? (
        <StatusLine tone="ok">
          {t('Everything is set up')} <span aria-hidden="true">🎉</span>
        </StatusLine>
      ) : (
        <StatusLine tone="checking">{summarizedState} …</StatusLine>
      )}

      <Card title={t('Setting up')} announceChanges className="mt-6 py-2">
        {steps.map((step, index) => (
          <ProgressRow
            key={step.label}
            label={step.label}
            isDone={step.isDone}
            isActive={index === activeIndex}
          />
        ))}
      </Card>

      {isDone ? (
        <>
          <ActionLink
            className="mt-6 justify-center"
            size="large"
            href={firstRunUrl}
            icon={Arrow}
          >
            {t('Open {0}', domain)}
          </ActionLink>
          <DomainAccessibleAlert domain={domain} />
        </>
      ) : (
        <p className="mt-6 flex flex-row items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Shield className="mt-0.5 h-4 w-4 flex-none" />
          <span>
            {t('You can leave this page open — we will email')} <b>{email}</b>{' '}
            {t('the moment everything is live.')}
          </span>
        </p>
      )}
    </div>
  );
};

const ProgressRow = ({
  label,
  isDone,
  isActive,
}: {
  label: string;
  isDone: boolean;
  isActive: boolean;
}) => (
  <CardRow isDimmed={!isDone && !isActive} icon={<StepIcon isDone={isDone} isActive={isActive} />}>
    <span className={`min-w-0 text-sm ${isDone ? '' : 'text-muted-foreground'}`}>
      {label}
    </span>
  </CardRow>
);

const StepIcon = ({ isDone, isActive }: { isDone: boolean; isActive: boolean }) => {
  if (isDone) return <Check className={`h-5 w-5 flex-none ${config.accentClassName}`} />;
  if (isActive) return <Loader className="h-5 w-5 flex-none text-muted-foreground" />;

  return (
    <span
      aria-hidden="true"
      className="ml-1.5 h-2 w-2 flex-none rounded-full border border-outline"
    />
  );
};

export const DomainAccessibleAlert = ({ domain }: { domain: string }) => {
  const [isPinged, setPinged] = useState<boolean>(false);
  const [accessible, setAccessible] = useState<boolean>(false);

  useEffect(() => {
    fetch(`https://${domain}/api/v2/auth/ident`)
      .then((response) => response.json())
      .then((validation) => validation?.odinId.toLowerCase() === domain && setAccessible(true))
      .catch()
      .finally(() => setPinged(true));
  }, [isPinged]);

  return isPinged && !accessible ? (
    <Alert type={'info'} isCompact={true} className="mt-6 text-left">
      <p>
        {t(
          `Although we have confirmed that your domain and identity is correctly setup and provisioned. Your identity might not be accessible yet, as it can take up to 24 hours for the DNS records to propagate.`
        )}
      </p>
    </Alert>
  ) : null;
};

export default CreateIdentityView;
