import ActionButton from '../ui/Buttons/ActionButton';
import {t} from '../../helpers/i18n/dictionary';
import {cleanDomain, cleanDomainInputInPlace} from '../../helpers/common';
import {
    OwnDomainProvisionState,
    useFetchIsOwnDomainAvailable,
} from '../../hooks/ownDomain/useOwnDomain';
import {useFetchManagedDomainsApexes} from '../../hooks/managedDomain/useManagedDomain';
import {useInvitationCodeField} from '../../hooks/invitationCode/useInvitationCodeField';
import {InvitationCodeField} from '../InvitationCodeField/InvitationCodeField';
import {useRequestSignupPass} from '../../hooks/signupPass/useSignupPass';
import {AlertError} from '../ErrorAlert/ErrorAlert';
import {RegionPicker} from '../Region/RegionPicker';
import {Region, RegionSource} from '../../helpers/region';
import {Input, Label} from '@homebase-id/common-app';
import {Arrow, Exclamation} from '@homebase-id/common-app/icons';
import {useNavigate} from "react-router-dom";

interface Props {
    domain: string;
    setDomain: React.Dispatch<React.SetStateAction<string>>;
    email: string;
    setEmail: React.Dispatch<React.SetStateAction<string>>;
    setProvisionState: React.Dispatch<React.SetStateAction<OwnDomainProvisionState>>;
    invitationCode: string | null
    region: Region | null;
    // Null when the region was picked by the user rather than detected
    regionSource: RegionSource | null;
    // Absent on a host that does not route regions: nothing to show, nothing to pick
    onRegionChange?: (region: Region) => void;
}

const EnteringDetails = ({
                             domain,
                             setDomain,
                             email,
                             setEmail,
                             setProvisionState,
                             invitationCode,
                             region,
                             regionSource,
                             onRegionChange,
                         }: Props) => {

    const navigate = useNavigate();

    //
    // API
    //
    // Availability is checked for the CLEANED domain: the live input deliberately keeps a
    // trailing dot while typing, which the server would (correctly) reject as invalid -
    // the user is asking about the domain without it
    const {
        data: isOwnDomainAvailable,
        error: errorIsOwnDomainAvailable,
        status: statusIsOwnDomainAvailable,
    } = useFetchIsOwnDomainAvailable(cleanDomain(domain) || '').fetchIsOwnDomainAvailable;

    const {
        fetchManagedDomainApexes: {data: managedDomainApexes},
    } = useFetchManagedDomainsApexes();

    // Before the DNS instructions: nobody should set those up and only then hear that we're busy
    const {mutate: requestPass, isPending: isRequestingPass, error: requestPassError} = useRequestSignupPass();

    const needsRegion = !!onRegionChange && !region;
    const codeField = useInvitationCodeField();

    //
    // RENDERING
    //

    return (
        <>
            <AlertError error={errorIsOwnDomainAvailable || requestPassError}/>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    e.currentTarget.reportValidity();

                    // Final cleanup (e.g. Enter-key submit skips the input's onBlur).
                    // Advancing right away is safe: the availability check already ran
                    // against the cleaned domain.
                    const cleaned = cleanDomain(domain);
                    if (cleaned !== domain) setDomain(cleaned);

                    // The zone is NOT created here: creating it requires proof of domain
                    // control, which only exists once the user has set up delegation or
                    // records - the DNS step's Validate action handles that
                    if (
                        cleaned &&
                        !needsRegion &&
                        codeField.isAccepted &&
                        !isRequestingPass &&
                        e.currentTarget.checkValidity() &&
                        isOwnDomainAvailable &&
                        statusIsOwnDomainAvailable === 'success'
                    )
                        requestPass(
                            {domain: cleaned, invitationCode},
                            {onSuccess: () => setProvisionState('DnsRecords')}
                        );

                    return false;
                }}
                className="max-w-3xl"
            >
                {/* Locked meanwhile: the pass is for the domain as it was submitted */}
                <fieldset disabled={isRequestingPass} className="min-w-0">
                <InvitationCodeField field={codeField}/>
                <div className="flex flex-row flex-wrap items-center">
                    <Label htmlFor="domain">{t('Your own domain')}</Label>
                    {isOwnDomainAvailable === false && domain ? (
                        <p className="order-1 ml-auto mt-2 flex flex-row items-center rounded-lg bg-surface-container-high px-2 py-1 md:order-none md:mt-0 md:rounded-b-none">
                            <Exclamation className="mr-2 h-5 w-5"/>
                            {t(`This domain isn't available, try another one`)}
                        </p>
                    ) : null}
                    <Input
                        key="ownDomain"
                        name="domain"
                        type="text"
                        required
                        placeholder={t('your.domain.here')}
                        value={domain}
                        // The in-place variant keeps the caret where the user is typing:
                        // storing a transformed value in a controlled input makes React
                        // rewrite input.value, which jumps the caret to the end
                        onChange={(e) => setDomain(cleanDomainInputInPlace(e.currentTarget))}
                        onBlur={() => setDomain(cleanDomain(domain))}
                    />
                </div>

                {/* Before the DNS records, not after: those records name this cluster's
                    nameservers and IP addresses, so which cluster serves the rest of the
                    flow has to be settled while it still costs nothing to change */}
                {onRegionChange ? (
                    <div className="mt-8">
                        <RegionPicker region={region} source={regionSource} onChange={onRegionChange}/>
                    </div>
                ) : null}

                <div className="mt-8">
                    <Label htmlFor="email">
                        {t('Your email')}
                        <small className="block text-sm font-normal text-muted-foreground">
                            {t(
                                'Your email will be used to send you updates about the status of your identity setup'
                            )}
                        </small>
                    </Label>

                    <Input
                        name="email"
                        type="email"
                        required
                        placeholder={t('someone@example.com')}
                        defaultValue={email}
                        onChange={(e) => setEmail(e.target.value.toLowerCase())}
                    />
                </div>

                <div className="mt-5 flex justify-between">

                    {managedDomainApexes && managedDomainApexes.length > 0 ? (
                        <ActionButton
                            type="secondary"
                            onClick={(e) => {
                                e.preventDefault();
                                navigate(`../managed-domain${window.location.search}`);
                            }}>
                            {t('« Back')}
                        </ActionButton>
                    ) : <div />}

                    <ActionButton
                        className="h-[2.66rem]"
                        icon={Arrow}
                        buttonType="submit"
                        isDisabled={needsRegion || !codeField.isAccepted || !(isOwnDomainAvailable && statusIsOwnDomainAvailable === 'success')}
                        state={
                            statusIsOwnDomainAvailable !== 'success'
                                ? statusIsOwnDomainAvailable
                                : isRequestingPass ? 'loading' : undefined
                        }
                    >
                        {t('Register your domain')}
                    </ActionButton>
                </div>
                </fieldset>
            </form>
        </>
    );
};

export default EnteringDetails;
