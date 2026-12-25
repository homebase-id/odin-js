import { Fragment, useEffect, useRef, useState } from 'react';
import { Input, Label } from '@homebase-id/common-app';
import { Arrow, Globe } from '@homebase-id/common-app/icons';
import ActionButton from '../ui/Buttons/ActionButton';
import { AlertError } from '../ErrorAlert/ErrorAlert';
import { StatusLine, StatusTone } from '../ui/StatusLine/StatusLine';
import { IdentityPreviewCard } from './IdentityPreviewCard';
import { t } from '../../helpers/i18n/dictionary';
import { useCheckInvitationCode } from '../../hooks/invitationCode/useCheckInvitationCode';
import { config } from '../../app/config';
import {
  ManagedDomainApex,
  useFetchIsManagedDomainAvailable,
} from '../../hooks/managedDomain/useManagedDomain';
import {
  cleanLabel,
  cleanLabelInPlace,
  domainFromPrefixAndApex,
  MAX_DNS_LABEL_LENGTH,
} from '../../helpers/common';

const PLACEHOLDER_NAMES = ['john', 'doe'];

interface ClaimNameProps {
  apexes: ManagedDomainApex[];
  domainApex: ManagedDomainApex;
  onApexChange: (apex: ManagedDomainApex) => void;
  prefixes: string[];
  onPrefixesChange: (prefixes: string[]) => void;
  domainPrefix: string;
  apexesError: unknown;
  // Set only while a name carried over by a region redirect is waiting on this
  // cluster's verdict. The name is already filled in; the step advances by
  // itself once this cluster's registry says it is free, and stays put with the
  // usual "taken" line when it is not.
  autoClaimDomain: string | null;
  invitationCode: string;
  invitationCodeNeeded: boolean;
  // Off on a host without codes: then there is no field. One that takes them has it, needed or not
  takesInvitationCodes: boolean;
  onInvitationCodeChange: (code: string) => void;
  onClaim: () => void;
  onUseOwnDomain: () => void;
}

const ClaimName = ({
  apexes,
  domainApex,
  onApexChange,
  prefixes,
  onPrefixesChange,
  domainPrefix,
  apexesError,
  autoClaimDomain,
  invitationCode,
  invitationCodeNeeded,
  takesInvitationCodes,
  onInvitationCodeChange,
  onClaim,
  onUseOwnDomain,
}: ClaimNameProps) => {
  const labelCount = domainApex.prefixLabels.length;
  const domain = domainFromPrefixAndApex(domainPrefix, domainApex.apex);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Debounce the value that drives the query key, not the change handler, so a
  // fast typist produces one lookup instead of one per keystroke
  const [debouncedPrefix, setDebouncedPrefix] = useState<string>(domainPrefix);
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedPrefix(domainPrefix), 500);
    return () => clearTimeout(timeout);
  }, [domainPrefix]);

  const {
    fetchIsManagedDomainAvailable: { data: isAvailable, error: availabilityError, status },
  } = useFetchIsManagedDomainAvailable(debouncedPrefix, domainApex.apex);

  // Until the debounce catches up the result belongs to a name the user has
  // already moved on from
  const isSettled = debouncedPrefix === domainPrefix;

  // The invitation code is checked with the server as it is typed, debounced like the name, and the
  // name cannot be claimed until it is accepted. An optional one can be left empty, but not wrong
  const trimmedCode = invitationCode.trim();
  const [debouncedCode, setDebouncedCode] = useState<string>(trimmedCode);
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedCode(trimmedCode), 500);
    return () => clearTimeout(timeout);
  }, [trimmedCode]);

  const {
    checkInvitationCode: { data: isCodeValid, status: codeStatus },
  } = useCheckInvitationCode(takesInvitationCodes && debouncedCode ? debouncedCode : undefined);

  const isCodeSettled = debouncedCode === trimmedCode;
  const isCodeAccepted =
    !takesInvitationCodes ||
    (trimmedCode
      ? isCodeSettled && codeStatus === 'success' && isCodeValid === true
      : !invitationCodeNeeded);

  const codeStatusLine = ((): { tone: StatusTone; text: string } => {
    if (!trimmedCode)
      return {
        tone: 'idle',
        text: invitationCodeNeeded
          ? t('Enter the code from your invitation')
          : t('No code? Leave this empty'),
      };
    if (!isCodeSettled || codeStatus === 'pending')
      return { tone: 'checking', text: t('Checking your invitation code …') };
    if (isCodeValid) return { tone: 'ok', text: t('Invitation code accepted') };
    return {
      tone: 'bad',
      text: invitationCodeNeeded
        ? t(`That code isn't valid (anymore)`)
        : t(`That code isn't valid (anymore). You can leave this empty`),
    };
  })();

  const canClaim =
    !!domainPrefix && isSettled && status === 'success' && isAvailable === true && isCodeAccepted;
  const isTaken = !!domainPrefix && isSettled && status === 'success' && isAvailable === false;

  // Gated on domainPrefix: the query is disabled until there is one, and a
  // disabled query reports 'pending' forever
  const isChecking = !!domainPrefix && (!isSettled || status === 'pending');

  // canClaim already means settled, fetched, and free ON THIS HOST, which is
  // exactly the condition a carried-over name has to meet before the flow may
  // pick up where it left off. The parent clears autoClaimDomain as it advances,
  // so pressing "Change my name" does not land straight back here.
  useEffect(() => {
    if (autoClaimDomain && autoClaimDomain === domain && canClaim) onClaim();
  }, [autoClaimDomain, domain, canClaim, onClaim]);

  const statusLine = ((): { tone: StatusTone; text: string } => {
    if (!domainPrefix)
      return {
        tone: 'idle',
        text:
          labelCount > 1
            ? t('Enter both parts of your name')
            : t('Only letters, numbers and hyphens'),
      };
    if (isChecking) return { tone: 'checking', text: t('Checking {0} …', domain) };
    if (status === 'error') return { tone: 'bad', text: t(`Couldn't check that name, try again`) };
    if (isAvailable) return { tone: 'ok', text: t('{0} is available', domain) };
    return { tone: 'bad', text: t('{0} is taken — try another name', domain) };
  })();

  // In-place cleaning keeps the caret where the user is typing; storing a transformed
  // value in a controlled input makes React rewrite input.value, jumping the caret to
  // the end (paste keeps plain cleanLabel - it replaces whole labels anyway)
  const onPrefixInput = (index: number, input: HTMLInputElement) => {
    const next = [...prefixes];
    next[index] = cleanLabelInPlace(input);
    onPrefixesChange(next);
  };

  const onApexSelect = (value: string) => {
    const next = apexes.find((apex) => apex.apex === value);
    if (!next) return;

    // Resize rather than keep: the server rejects a mismatched label count
    onPrefixesChange(
      Array.from({ length: next.prefixLabels.length }, (_, index) => prefixes[index] ?? '')
    );
    onApexChange(next);
  };

  return (
    <>
      <AlertError error={apexesError || availabilityError} />

      <form
        className="w-full"
        onSubmit={(e) => {
          e.preventDefault();
          if (canClaim) onClaim();
        }}
      >
        {takesInvitationCodes ? (
          <div className="mb-8">
            <Label htmlFor="invitationCode">
              {invitationCodeNeeded ? t('Your invitation code') : t('Invitation code (optional)')}
            </Label>
            <Input
              id="invitationCode"
              name="invitation-code"
              required={invitationCodeNeeded}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={invitationCode}
              placeholder="K7QX-M2PD-9FHW"
              onChange={(e) => onInvitationCodeChange(e.target.value)}
            />
            <StatusLine tone={codeStatusLine.tone} className="min-h-[1.5rem]">
              {codeStatusLine.text}
            </StatusLine>
          </div>
        ) : null}

        <div className="flex flex-row flex-wrap items-baseline justify-between gap-2">
          <Label htmlFor="prefix0" className="mb-0">
            {t('Choose your name')}
          </Label>
          <span className="text-sm text-muted-foreground">
            {labelCount > 1 ? t('two parts, e.g. john.doe') : t('one word, e.g. john')}
          </span>
        </div>

        <div
          className={`mt-2 flex items-stretch overflow-hidden rounded-lg border bg-background transition-colors focus-within:ring-2 ${
            isTaken
              ? 'border-destructive'
              : `border-outline ${config.accentFocusClassName}`
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center pl-3">
            {domainApex.prefixLabels.map((serverLabel, index) => (
              <Fragment key={index}>
                {index > 0 ? (
                  <span aria-hidden="true" className="select-none px-1 font-mono text-muted-foreground">
                    .
                  </span>
                ) : null}
                <input
                  id={`prefix${index}`}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  name={`prefix${index}`}
                  type="text"
                  value={prefixes[index] ?? ''}
                  // The server-provided label ("First name", "Surname", …) carries
                  // the meaning; the visible hint is only john/doe
                  aria-label={serverLabel}
                  placeholder={PLACEHOLDER_NAMES[index] ?? 'name'}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={MAX_DNS_LABEL_LENGTH}
                  required
                  className="w-full min-w-0 bg-transparent py-3 font-mono text-base text-foreground outline-none placeholder:text-muted-foreground"
                  onChange={(e) => onPrefixInput(index, e.currentTarget)}
                  onKeyDown={(e) => {
                    if ((e.key === '.' || e.key === ' ') && index < labelCount - 1) {
                      e.preventDefault();
                      inputRefs.current[index + 1]?.focus();
                    }
                    if (e.key === 'Backspace' && !prefixes[index] && index > 0) {
                      inputRefs.current[index - 1]?.focus();
                    }
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text').trim();
                    if (!pasted) return;
                    e.preventDefault();

                    // Someone pasting "john.doe" means to fill both boxes
                    const segments = pasted.split(/[.\s]+/).filter(Boolean);
                    const next = [...prefixes];
                    segments.slice(0, labelCount - index).forEach((segment, offset) => {
                      next[index + offset] = cleanLabel(segment);
                    });
                    onPrefixesChange(next);
                  }}
                />
              </Fragment>
            ))}
          </div>

          <div className="flex-none border-l border-outline bg-surface-container-high">
            <select
              aria-label={t('Domain ending')}
              value={domainApex.apex}
              onChange={(e) => onApexSelect(e.target.value)}
              className="h-full cursor-pointer bg-transparent px-3 py-3 font-mono text-base leading-6 text-foreground outline-none"
            >
              {apexes.map((apex) => (
                <option key={apex.apex} value={apex.apex}>
                  .{apex.apex}
                </option>
              ))}
            </select>
          </div>
        </div>

        <StatusLine tone={statusLine.tone} className="min-h-[1.5rem]">
          {statusLine.text}
        </StatusLine>

        <IdentityPreviewCard className="mt-6" domainPrefix={domainPrefix} apex={domainApex.apex} />

        <div className="mt-6 flex flex-col gap-3">
          <ActionButton
            className="justify-center"
            size="large"
            icon={Arrow}
            buttonType="submit"
            isDisabled={!canClaim}
            state={isChecking ? 'loading' : undefined}
          >
            {canClaim ? t('Claim {0}', domain) : t('Claim your name')}
          </ActionButton>

          <ActionButton
            type="secondary"
            className="justify-center"
            icon={Globe}
            onClick={(e) => {
              e.preventDefault();
              onUseOwnDomain();
            }}
          >
            {t('Already own a domain? Use it instead')}
          </ActionButton>
        </div>
      </form>
    </>
  );
};

export default ClaimName;
