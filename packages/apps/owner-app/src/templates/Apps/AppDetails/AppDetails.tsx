import { TRANSIENT_TEMP_DRIVE_ALIAS } from '@homebase-id/js-lib/core';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DrivePurgeStatus } from '../../../components/Drives/DrivePurgeStatus/DrivePurgeStatus';
import { maySignDocuments, useApp, useZkPasswordPrompt } from '../../../hooks/apps/useApp';
import { ZkPasswordField } from '../../AppDefinition/ZkPasswordField';
import LoadingDetailPage from '../../../components/ui/Loaders/LoadingDetailPage/LoadingDetailPage';
import DrivePermissionView from '../../../components/PermissionViews/DrivePermissionView/DrivePermissionView';
import PermissionView from '../../../components/PermissionViews/PermissionView/PermissionView';
import Section, { SectionTitle } from '../../../components/ui/Sections/Section';
import { AppClientRegistration } from '../../../provider/app/AppManagementProviderTypes';
import { ReactNode, useState } from 'react';
import { useAppClients } from '../../../hooks/apps/useAppClients';
import { useEnrollmentCandidates } from '../../../hooks/apps/useEnrollmentCandidates';
import { EnrollCandidatesDialog } from '../../../components/Circles/EnrollCandidatesDialog/EnrollCandidatesDialog';
import { useDrives } from '../../../hooks/drives/useDrives';
import { drivesEqual, stringGuidsEqual } from '@homebase-id/js-lib/helpers';
import { PageMeta, getOwnerCirclePath } from '@homebase-id/common-app';
import CirclePermissionSelectorDialog from '../../../components/Apps/CirclePermissionSelectorDialog/CirclePermissionSelectorDialog';
import PermissionSelectorDialog from '../../../components/Apps/PermissionSelectorDialog/PermissionSelectorDialog';
import DrivePermissionSelectorDialog from '../../../components/Drives/DrivePermissionSelectorDialog/DrivePermissionSelectorDialog';
import {
  useCircles,
  t,
  ErrorNotification,
  ActionButton,
  Alert,
  CirclePermissionView,
} from '@homebase-id/common-app';
import {
  Grid,
  Refresh,
  Trash,
  Times,
  Pencil,
  HardDrive,
  Arrow,
  Circles as CirclesIcon,
} from '@homebase-id/common-app/icons';
import { CircleDefinition, DriveGrant } from '@homebase-id/js-lib/network';
import {
  CircleMemberIdentities,
  Fact,
  OWNERSHIP_HINTS,
  formatTimestamp,
} from '../../../components/Apps/AppOverviewParts';
import {
  DriveSize,
  DriveView,
} from '../../../components/PermissionViews/DrivePermissionView/DrivePermissionView';
import { useDriveSizes } from '../../../hooks/drives/useDrive';

/**
 * How many devices to show before the list is cut short. Five is enough to recognise the machines
 * you use without the section owning the page.
 */
const DEVICE_PREVIEW_COUNT = 5;

const AppDetails = () => {
  const { appKey } = useParams();
  const decodedAppKey = appKey ? decodeURIComponent(appKey) : undefined;
  const navigate = useNavigate();
  const {
    fetch: { data: app, isLoading: appLoading },
    revokeApp: { mutate: revokeApp, status: revokeAppStatus, error: revokeAppError },
    allowApp: { mutate: allowApp, status: allowAppStatus, error: allowAppError },
    uninstallApp: { mutateAsync: uninstallApp, status: uninstallAppStatus, error: uninstallAppError },
    updateAuthorizedCircles: {
      mutate: updateCircles,
      status: updateCirclesState,
      error: updateCirclesError,
    },
    updatePermissions: {
      mutate: updatePermissions,
      status: updatePermissionsState,
      error: updatePermissionsError,
      reset: resetUpdatePermissions,
    },
    setZkPassword,
  } = useApp({ appId: decodedAppKey });

  // Giving the permission to sign documents needs the password when this session holds no zero-knowledge key
  const passwordPrompt = useZkPasswordPrompt();

  const {
    fetch: { data: appClients },
  } = useAppClients({ appId: decodedAppKey });

  const { data: circles } = useCircles().fetch;
  const { data: drives } = useDrives().fetch;

  const [circleEditState, setCircleEditState] = useState<
    'circle' | 'permission' | 'drives' | undefined
  >();
  const [isPermissionEditOpen, setIsPermissionEditOpen] = useState(false);
  const [showAllDevices, setShowAllDevices] = useState(false);
  const [isDrivesEditOpen, setIsDrivesEditOpen] = useState(false);

  const [isSavingSigning, setIsSavingSigning] = useState(false);
  const [permissionEditKey, setPermissionEditKey] = useState(0);

  const closePermissionEdit = () => {
    setZkPassword(undefined);
    passwordPrompt.reset();
    setIsPermissionEditOpen(false);
  };

  const cancelPermissionEdit = () => {
    // A running save that gives the permission to sign can't be taken back: the dialog waits for it
    if (isSavingSigning) return;
    if (passwordPrompt.needsPassword) resetUpdatePermissions();
    // A new dialog next time: ticks that were not saved, the permission to sign among them, are forgotten
    setPermissionEditKey((key) => key + 1);
    closePermissionEdit();
  };

  const permissionKeys = app?.grant.permissionSet?.keys?.reduce((acc: number[], key: number) => {
    if (!acc.includes(key)) acc.push(key);
    else console.warn('Duplicate permission key', key);
    return acc;
  }, []);

  // Ownership, the same way the overview computes it: a circle or drive names its owning app, and
  // that is a different relationship from the grants below. An app can own a circle it does not
  // authorize, and hold a grant on a drive it does not own.
  const ownedCircles = (circles ?? []).filter((circle) =>
    stringGuidsEqual(decodedAppKey, circle.appId)
  );

  const ownedDrives = (drives ?? []).filter((drive) =>
    stringGuidsEqual(decodedAppKey, drive.appId ?? undefined)
  );
  const ownedDriveSizes = useDriveSizes(ownedDrives);

  const authorizedCircleDefs = (app?.authorizedCircles ?? [])
    .map((circleId) => (circles ?? []).find((circle) => stringGuidsEqual(circle.id, circleId)))
    .filter((circle): circle is NonNullable<typeof circle> => !!circle);

  // The automatic transient-drive grant is left out, as DrivePermissionView hides it: an app whose
  // only grant is that one reads as having no access, rather than as an empty list.
  const driveGrants = app?.grant.driveGrants?.reduce((acc: DriveGrant[], grant) => {
    if (stringGuidsEqual(grant.permissionedDrive.drive.alias, TRANSIENT_TEMP_DRIVE_ALIAS))
      return acc;
    if (
      !acc.some((drive) =>
        drivesEqual(drive.permissionedDrive.drive, grant.permissionedDrive.drive)
      )
    )
      acc.push(grant);
    else console.warn('Duplicate drive grant', grant);
    return acc;
  }, [] as DriveGrant[]);

  if (appLoading) return <LoadingDetailPage />;
  if (!app || !decodedAppKey) return <>{t('No matching app found')}</>;

  return (
    <>
      <ErrorNotification error={allowAppError || revokeAppError || uninstallAppError} />
      <DrivePurgeStatus appId={decodedAppKey} className="mb-5" />
      <PageMeta
        icon={Grid}
        browserTitle={app.name}
        title={
          <span>
            {app.name}
            {app.corsHostName ? <small className="block text-sm">{app.corsHostName}</small> : null}
          </span>
        }
        breadCrumbs={[
          { href: '/owner/apps', title: 'My apps' },
          { title: app.name ?? '' },
        ]}
        actions={
          // Restoring is safe, so it stays up here; revoking and uninstalling are in the danger zone below.
          app.isRevoked ? (
            <ActionButton
              type="primary"
              className="my-auto"
              onClick={() => allowApp({ appId: decodedAppKey })}
              state={allowAppStatus}
              icon={Refresh}
              confirmOptions={{
                type: 'info',
                title: t('Restore App'),
                buttonText: t('Restore'),
                body: `${t('Are you sure you want to restore')} ${app.name} ${t(
                  'and allow access to your identity'
                )}`,
              }}
            >
              {t('Restore app')}
            </ActionButton>
          ) : null
        }
      />

      {app.isRevoked && (
        <Alert type="critical" title={t('App is revoked')} className="mb-5">
          {t('This app is revoked, it no longer has the access provided')}
        </Alert>
      )}

      {/* Capped, because this is the first section on the page and an app logged in from many
          devices pushed everything else -- permissions, ownership, circles -- off the screen. The
          count stays in the heading so a shortened list still says how many there are. */}
      {appClients ? (
        <Section title={`${t('Devices')} (${appClients.length})`}>
          <div className="grid grid-flow-row gap-4">
            {appClients?.length ? (
              <>
                {(showAllDevices ? appClients : appClients.slice(0, DEVICE_PREVIEW_COUNT)).map(
                  (appClient, index) => (
                    <ClientView
                      appId={app.appId}
                      appClient={appClient}
                      key={`${appClient.accessRegistrationId}_${index}`}
                    />
                  )
                )}
                {appClients.length > DEVICE_PREVIEW_COUNT ? (
                  <button
                    type="button"
                    onClick={() => setShowAllDevices(!showAllDevices)}
                    className="mr-auto text-sm text-muted-foreground hover:underline"
                  >
                    {showAllDevices
                      ? t('Show fewer')
                      : `${t('Show all')} ${appClients.length} ${t('devices')}`}
                  </button>
                ) : null}
              </>
            ) : (
              <p className="text-muted-foreground">{t('No devices currently logged in')}</p>
            )}
          </div>
        </Section>
      ) : null}

      <Section title={t('Details')}>
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
            <Fact label={t('App id')}>
              <span className="break-all font-mono text-muted-foreground">{app.appId}</span>
            </Fact>
            <Fact label={t('Slug')}>
              {app.appSlug ? (
                <span className="break-all font-mono">{app.appSlug}</span>
              ) : (
                <span className="text-muted-foreground">{t('None')}</span>
              )}
            </Fact>
            <Fact label={t('CORS host')}>
              {app.corsHostName || <span className="text-muted-foreground">{t('None')}</span>}
            </Fact>
            <Fact label={t('Revoked')}>
              {app.isRevoked || app.grant?.isRevoked ? t('Yes') : t('No')}
            </Fact>
            <Fact label={t('Peer access (ICR key)')} hint={OWNERSHIP_HINTS.icrKey}>
              {app.grant?.hasIcrKey === undefined
                ? t('Unknown')
                : app.grant.hasIcrKey
                  ? t('Yes')
                  : t('No')}
            </Fact>
            {app.created ? (
              <Fact label={t('First used')}>{formatTimestamp(app.created)}</Fact>
            ) : null}
            {app.modified ? (
              <Fact label={t('Last updated')}>{formatTimestamp(app.modified)}</Fact>
            ) : null}
          </dl>
        </div>
      </Section>

      {/* Ownership, not access. An app owns the drives and circles it brought with it; the grants
          below are what it (and your connections) may reach -- a different question, and usually a
          different set. Side by side on a wide screen, stacked on a narrow one, the same way the
          permission sections below do it. */}
      <SectionTitle
        title={
          <>
            {t('What this app brought with it:')}
            <small className="block text-sm text-muted-foreground">
              {t('The drives and circles this app owns, whoever may reach them')}
            </small>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-flow-col sm:grid-cols-2">
        {/* Owning and reaching are separate: System, Community and Photo each own a drive they
            hold no grant on. Worth saying out loud, since the two lists look alike. The line goes
            in the title so it sits above the section's rule, like the headings above. */}
        <Section
          title={
            <>
              {`${t('Drives it owns')} (${ownedDrives.length})`}
              {ownedDrives.length && ownedDriveSizes.total ? (
                <DriveSize
                  {...ownedDriveSizes.total}
                  className="block text-sm font-normal text-muted-foreground"
                />
              ) : null}
              <small className="block max-w-prose text-sm font-normal text-muted-foreground">
                {t(
                  'Drives this app created and names. Owning one does not by itself let the app read or write it -- that comes from the grants below.'
                )}
              </small>
            </>
          }
        >
          {ownedDrives.length ? (
            <div className="-my-4">
              {ownedDrives.map((drive, index) => (
                <DriveView
                  drive={drive}
                  sizeInfo={ownedDriveSizes.sizes[index]}
                  className="my-4"
                  key={`${drive.targetDriveInfo.alias}-${drive.targetDriveInfo.type}`}
                />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">{t('No drives owned by this app')}</p>
          )}
        </Section>

        <Section title={`${t('Circles it owns')} (${ownedCircles.length})`}>
          {/* Names and a way through, nothing more. The circle's own page is where its fields
              live, and repeating them here made two places to read and keep in step. */}
          {ownedCircles.length ? (
            <div className="-my-4">
              {ownedCircles.map((circle) => (
                <div key={circle.id} className="my-4 flex flex-col">
                  <div className="flex flex-row">
                    <Link
                      to={getOwnerCirclePath(circle.appId, circle.id ?? '')}
                      className="flex flex-row hover:text-foreground hover:underline"
                    >
                      <CirclesIcon className="mb-auto mr-3 mt-1 h-6 w-6 flex-shrink-0" />
                      <div className="mr-2 flex flex-col">
                        <p className="my-auto">{circle.name}</p>
                      </div>
                      <Arrow className="my-auto ml-auto h-5 w-5" />
                    </Link>
                  </div>
                  <EnrollmentOffer appId={decodedAppKey} circle={circle} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">{t('No circles owned by this app')}</p>
          )}
        </Section>
      </div>

      <SectionTitle
        title={
          <>
            {t('The app itself:')}
            <small className="block text-sm text-muted-foreground">
              {t('This describes what the app is allowed to access')}
            </small>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-flow-col sm:grid-cols-2">
        <Section
          title={t('Permissions')}
          actions={
            <ActionButton type="mute" onClick={() => setIsPermissionEditOpen(true)} icon={Pencil} />
          }
        >
          {permissionKeys?.length ? (
            <div className="-my-4">
              {permissionKeys.map((permissionLevel) => {
                return (
                  <PermissionView
                    key={`${permissionLevel}`}
                    permission={permissionLevel}
                    className="my-4"
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex flex-row">
              <p className="my-auto text-muted-foreground">
                {t("This app doesn't have any special permissions")}
              </p>
            </div>
          )}
        </Section>

        <Section
          title={
            <>
              {t('Drives')}
              <small className="block max-w-prose text-sm font-normal text-muted-foreground">
                {t('What this app may read and write, including drives other apps own.')}
              </small>
            </>
          }
          actions={
            <ActionButton type="mute" onClick={() => setIsDrivesEditOpen(true)} icon={Pencil} />
          }
        >
          {driveGrants?.length ? (
            <div className="-my-4">
              {driveGrants.map((grant) => {
                return (
                  <DrivePermissionView
                    key={`${grant?.permissionedDrive?.drive?.alias}-${grant?.permissionedDrive?.drive?.type}`}
                    driveGrant={grant}
                    className="my-4"
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex flex-row">
              <p className="my-auto text-muted-foreground">{t("This app doesn't have any access")}</p>
            </div>
          )}
        </Section>
      </div>

      <SectionTitle
        title={
          <>
            {t('Access your connections get')}
            <small className="block text-sm text-muted-foreground">
              {t(
                'Pick which of your circles this app should work with. Everyone in those circles gets the access shown below -- the drives and permissions listed -- so they can use this app with you. Take a circle off this list and its members lose that access.'
              )}
            </small>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-flow-col sm:grid-cols-3">
        <Section
          title={t('Circles this app works with')}
          actions={
            <ActionButton type="mute" onClick={() => setCircleEditState('circle')} icon={Pencil} />
          }
        >
          {authorizedCircleDefs.length ? (
            <div className="flex flex-col gap-4">
              <ul className="-my-4">
                {authorizedCircleDefs.map((circleDef) => (
                  <CirclePermissionView circleDef={circleDef} key={circleDef.id} className="my-4" />
                ))}
              </ul>

              {/* Who the grant above actually lands on. Editing circle access without seeing the
                  identities behind it is the part of this page that was guesswork. Its own button
                  opens the list, so it needs no section around it. */}
              <CircleMemberIdentities
                appName={app.name}
                circles={authorizedCircleDefs}
                grants={app.circleMemberPermissionSetGrantRequest.drives ?? []}
                drives={drives}
              />
            </div>
          ) : (
            <div className="flex flex-row">
              <p className="my-auto text-muted-foreground">{t("This app doesn't have any access")}</p>
            </div>
          )}
        </Section>
        <Section
          title={t('Drives')}
          actions={
            <ActionButton type="mute" onClick={() => setCircleEditState('drives')} icon={Pencil} />
          }
        >
          {app.circleMemberPermissionSetGrantRequest.drives?.length ? (
            <div className="-my-4">
              {app.circleMemberPermissionSetGrantRequest.drives.map((grant) => {
                return (
                  <DrivePermissionView
                    key={`${grant?.permissionedDrive?.drive?.alias}-${grant?.permissionedDrive?.drive?.type}`}
                    driveGrant={grant}
                    className="my-4"
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex flex-row">
              <p className="my-auto text-muted-foreground">
                {t("This app doesn't have any drive access for circles")}
              </p>
            </div>
          )}
        </Section>
        <Section
          title={t('Permissions')}
          actions={
            <ActionButton
              type="mute"
              onClick={() => setCircleEditState('permission')}
              icon={Pencil}
            />
          }
        >
          {app.circleMemberPermissionSetGrantRequest.permissionSet?.keys?.length ? (
            <div className="-my-4">
              {app.circleMemberPermissionSetGrantRequest.permissionSet.keys.map(
                (permissionLevel) => {
                  return (
                    <PermissionView
                      key={`${permissionLevel}`}
                      permission={permissionLevel}
                      className="my-4"
                    />
                  );
                }
              )}
            </div>
          ) : (
            <div className="flex flex-row">
              <p className="my-auto text-muted-foreground">
                {t("This app doesn't have any special access for circles")}
              </p>
            </div>
          )}
        </Section>
      </div>

      {!app.isBuiltIn && (
        <Section
          title={
            <>
              {t('Danger zone')}
              <small className="block text-sm font-normal text-muted-foreground">
                {t('Revoking can be undone. Uninstalling cannot.')}
              </small>
            </>
          }
          className="border-destructive/60"
        >
          <div className="flex flex-col gap-5">
            <DangerAction
              title={t('Revoke app')}
              description={t(
                'Cuts the app and every device using it off from your identity. Nothing is deleted, and you can restore it at any time.'
              )}
              hint={app.isRevoked ? t('Already revoked; restore it at the top of this page.') : undefined}
            >
              <ActionButton
                type="remove"
                onClick={() => revokeApp({ appId: decodedAppKey })}
                state={revokeAppStatus}
                icon={Times}
                disabled={app.isRevoked}
                confirmOptions={{
                  type: 'warning',
                  title: t('Revoke App'),
                  buttonText: t('Revoke'),
                  body: `${t('Are you sure you want to revoke')} ${app.name} ${t(
                    'from all access to your identity'
                  )}`,
                }}
              >
                {t('Revoke app')}
              </ActionButton>
            </DangerAction>

            <DangerAction
              title={t('Uninstall app')}
              description={t(
                'Deletes the app from your identity, with the circles and drives it owns and everything on them. Your connections lose everything it granted them.'
              )}
              hint={!app.isRevoked ? t('Revoke the app first.') : undefined}
            >
              <ActionButton
                type="remove"
                onClick={async () => {
                  await uninstallApp({ appId: decodedAppKey, deleteOwnedCirclesAndDrives: true });
                  navigate('/owner/apps');
                }}
                state={uninstallAppStatus}
                icon={Trash}
                disabled={!app.isRevoked}
                confirmOptions={{
                  type: 'critical',
                  title: t('Uninstall App'),
                  buttonText: t('Uninstall'),
                  body: uninstallWarning(app.name, ownedDrives, ownedCircles),
                  trickQuestion: {
                    question: `${t('To confirm, type')} "${t('uninstall')} ${app.name}":`,
                    answer: `${t('uninstall')} ${app.name}`,
                  },
                }}
              >
                {t('Uninstall app')}
              </ActionButton>
            </DangerAction>
          </div>
        </Section>
      )}

      <CirclePermissionSelectorDialog
        title={`${t('Edit circles within')} "${app.name}"`}
        circleIds={app.authorizedCircles}
        defaultValue={app.circleMemberPermissionSetGrantRequest}
        drives={
          drives?.filter((drive) =>
            app.grant.driveGrants.some(
              (grant) =>
                stringGuidsEqual(
                  grant.permissionedDrive.drive.alias,
                  drive.targetDriveInfo.alias
                ) &&
                stringGuidsEqual(grant.permissionedDrive.drive.type, drive.targetDriveInfo.type)
            )
          ) ?? []
        }
        error={updateCirclesError}
        confirmState={updateCirclesState}
        isOpen={!!circleEditState}
        hideCircleSelector={circleEditState !== 'circle'}
        hidePermissionSelector={circleEditState !== 'permission'}
        hideDriveSelector={circleEditState !== 'drives'}
        onCancel={() => setCircleEditState(undefined)}
        onConfirm={async (newCircleIds, permissionGrant) => {
          await updateCircles({
            appId: app.appId,
            circleIds: newCircleIds,
            circleMemberPermissionGrant: permissionGrant,
          });
          setCircleEditState(undefined);
        }}
      />
      <PermissionSelectorDialog
        key={permissionEditKey}
        title={`${t('Edit permissions')} "${app.name}"`}
        defaultValue={app.grant.permissionSet}
        error={passwordPrompt.shownError(updatePermissionsError)}
        confirmState={passwordPrompt.buttonState(updatePermissionsState)}
        isOpen={isPermissionEditOpen}
        onCancel={cancelPermissionEdit}
        onConfirm={async (newPermissionSet) => {
          const request = {
            appId: app.appId,
            permissionSet: newPermissionSet,
            drives: app.grant.driveGrants,
          };
          // With the permission to sign documents the save may ask for the password: the dialog stays until it is saved
          if (maySignDocuments(newPermissionSet)) {
            if (isSavingSigning) return;
            setIsSavingSigning(true);
            return updatePermissions(request, {
              onSuccess: closePermissionEdit,
              onError: passwordPrompt.onError,
              onSettled: () => setIsSavingSigning(false),
            });
          }

          await updatePermissions(request);
          closePermissionEdit();
        }}
      >
        {(chosen) =>
          passwordPrompt.needsPassword && maySignDocuments(chosen) ? (
            <ZkPasswordField onChange={setZkPassword} text={passwordPrompt.text} />
          ) : null
        }
      </PermissionSelectorDialog>
      <DrivePermissionSelectorDialog
        title={`${t('Edit drive access by')} "${app.name}"`}
        defaultValue={app.grant.driveGrants}
        allowOwnerOnlyDrives={true}
        error={updatePermissionsError}
        confirmState={updatePermissionsState}
        isOpen={isDrivesEditOpen}
        onCancel={() => setIsDrivesEditOpen(false)}
        onConfirm={async (newDriveGrants) => {
          await updatePermissions({
            appId: app.appId,
            permissionSet: app.grant.permissionSet,
            drives: newDriveGrants,
          });
          setIsDrivesEditOpen(false);
        }}
      />
    </>
  );
};

const ClientView = ({
  appId,
  appClient,
  className,
}: {
  appId: string;
  appClient: AppClientRegistration;
  className?: string;
}) => {
  const {
    revokeClient: {
      mutateAsync: revokeClient,
      status: revokeClientStatus,
      reset: resetRevokeClient,
    },
    allowClient: { mutateAsync: allowClient, status: allowClientStatus, reset: resetAllowClient },
    removeClient: {
      mutateAsync: removeClient,
      status: removeClientStatus,
      reset: resetRemoveClient,
    },
  } = useAppClients({});

  return (
    <div
      className={`flex flex-row items-center ${
        appClient.isRevoked ? 'hover:opactiy-90 opacity-50' : ''
      } ${className ?? ''}`}
    >
      <HardDrive className="mb-auto mr-3 mt-1 h-6 w-6" />
      <div className="mr-2 flex flex-col">
        {appClient.friendlyName}
        <small className="block text-sm">
          <span className="capitalize">{appClient.accessRegistrationClientType}</span> |{' '}
          {t('Created')}: {new Date(appClient.created).toLocaleDateString()}
        </small>
      </div>
      {!appClient.isRevoked ? (
        <ActionButton
          icon={Times}
          type="secondary"
          size="square"
          className="ml-2"
          onClick={async () => {
            resetAllowClient();
            resetRemoveClient();

            await revokeClient({ appId, registrationId: appClient.accessRegistrationId });
          }}
          state={revokeClientStatus}
        />
      ) : (
        <>
          <ActionButton
            icon={Refresh}
            type="primary"
            size="square"
            className="ml-2"
            onClick={async () => {
              resetRevokeClient();
              resetRemoveClient();

              await allowClient({ appId, registrationId: appClient.accessRegistrationId });
            }}
            state={allowClientStatus}
          />
          <ActionButton
            icon={Trash}
            type="remove"
            size="square"
            className="ml-2"
            onClick={async () => {
              resetRevokeClient();
              resetAllowClient();

              await removeClient({ appId, registrationId: appClient.accessRegistrationId });
            }}
            confirmOptions={{
              type: 'warning',
              title: `${t('Remove Client')} "${appClient.friendlyName}"`,
              body: t(
                'Are you sure you want to remove this client? If you ever want to undo this, you will have to register the client again.'
              ),
              buttonText: t('Remove'),
            }}
            state={removeClientStatus}
          />
        </>
      )}
    </div>
  );
};

/** One row of the danger zone: what the action does, why it is unavailable (if it is), and its button. */
const DangerAction = ({
  title,
  description,
  hint,
  children,
}: {
  title: string;
  description: string;
  hint?: string;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
    <div className="flex-grow">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{description}</p>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
    <div className="flex-shrink-0">{children}</div>
  </div>
);

/** Names everything an uninstall deletes, so the owner confirms the actual drives and circles, not a category. */
const uninstallWarning = (
  appName: string,
  ownedDrives: { name?: string }[],
  ownedCircles: { name?: string }[]
) =>
  [
    `${t('Uninstalling')} ${appName} ${t(
      'deletes it from your identity, and your connections lose everything it granted them.'
    )}`,
    ownedDrives.length
      ? `${t('These drives are deleted, with every file on them')}:\n${ownedDrives
          .map((drive) => `  • ${drive.name}`)
          .join('\n')}\n${t('To keep any of their files, export the drive from its page first.')}`
      : undefined,
    ownedCircles.length
      ? `${t('These circles are deleted, and their members lose what the circles granted')}:\n${ownedCircles
          .map((circle) => `  • ${circle.name}`)
          .join('\n')}`
      : undefined,
    t('Copies your connections already received stay with them. This cannot be undone.'),
  ]
    .filter(Boolean)
    .join('\n\n');

export default AppDetails;

/**
 * That this circle has contacts waiting, and a way into reviewing them.
 *
 * A prompt, not the action: the action grants drive access and belongs behind a list you can read.
 * Understated on purpose -- it can be ignored for free and will still be here next time, with a
 * larger count as more reviews happen.
 */
const EnrollmentOffer = ({ appId, circle }: { appId?: string; circle: CircleDefinition }) => {
  const {
    fetch: { data: candidates },
  } = useEnrollmentCandidates(appId);
  const [isOpen, setIsOpen] = useState(false);

  // Circles with nothing to offer are omitted server-side, so absence means nothing to do.
  const offer = candidates?.find((c) => stringGuidsEqual(c.circleId, circle.id));
  if (!offer?.candidates?.length) return null;

  // Enums arrive as camelCase strings, not their numeric values. Naming the reason beats
  // "some contacts".
  const who = offer.grantOn === 'review' ? t('reviewed contacts are') : t('contacts are');

  return (
    <div className="ml-9 mt-1 flex flex-row flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">
        {offer.candidates.length} {t('of your')} {who} {t('not in this circle.')}
      </span>
      <button
        type="button"
        className="text-primary hover:underline"
        onClick={() => setIsOpen(true)}
      >
        {t('Review and add')}
      </button>

      <EnrollCandidatesDialog circle={circle} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </div>
  );
};
