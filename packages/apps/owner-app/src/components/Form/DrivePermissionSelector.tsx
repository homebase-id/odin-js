import { useState } from 'react';
import { DriveDefinition } from '@homebase-id/js-lib/core';
import { t, Label } from '@homebase-id/common-app';
import { HardDrive } from '@homebase-id/common-app/icons';
import DrivePermissionFlagEditor from './DrivePermissionFlagEditor';
import { DriveGrant } from '@homebase-id/js-lib/network';
import { drivesEqual } from '@homebase-id/js-lib/helpers';

const DrivePermissionSelector = ({
  drives,
  driveGrants,
  allowOwnerOnlyDrives,
  onChange,
}: {
  drives: DriveDefinition[];
  driveGrants: DriveGrant[];
  allowOwnerOnlyDrives?: boolean;
  onChange: (val: DriveGrant[]) => void;
}) => {
  // The grants as the dialog opened, so a grant taken away and given back keeps its own window
  const [openedWith] = useState(driveGrants);
  return (
    <>
      {drives?.length ? (
        <div className="-mb-2">
          {drives
            .filter((drive) => allowOwnerOnlyDrives || !drive.ownerOnly)
            .map((drive, index) => {
              const defaultVal =
                driveGrants?.find(
                  (driveGrant) =>
                    driveGrant.permissionedDrive.drive.alias === drive.targetDriveInfo.alias &&
                    driveGrant.permissionedDrive.drive.type === drive.targetDriveInfo.type
                )?.permissionedDrive.permission ?? [];

              return (
                <div
                  key={index}
                  className={`my-2 flex w-full select-none flex-row rounded-lg border p-4 ${
                    defaultVal?.length > 0 && 'bg-surface-container-high'
                  }`}
                >
                  <HardDrive className="my-auto mr-3 h-6 w-6" />
                  <Label
                    htmlFor={`${drive.targetDriveInfo.alias}-${drive.targetDriveInfo.type}`}
                    className="mb-auto mr-2 mt-auto"
                  >
                    {drive.name}
                    <small className="block text-sm text-muted-foreground">
                      {drive.allowAnonymousReads && t('Allows anonymous read access')}
                    </small>
                  </Label>
                  <DrivePermissionFlagEditor
                    className="my-auto ml-auto"
                    defaultValue={
                      driveGrants?.find(
                        (driveGrant) =>
                          driveGrant.permissionedDrive.drive.alias ===
                            drive.targetDriveInfo.alias &&
                          driveGrant.permissionedDrive.drive.type === drive.targetDriveInfo.type
                      )?.permissionedDrive.permission ?? []
                    }
                    onChange={(value) => {
                      if (value?.length > 0) {
                        onChange([
                          ...(driveGrants?.filter(
                            (driveGrant) =>
                              driveGrant.permissionedDrive?.drive.alias !==
                                drive.targetDriveInfo.alias ||
                              driveGrant.permissionedDrive?.drive.type !==
                                drive.targetDriveInfo.type
                          ) || []),
                          {
                            permissionedDrive: {
                              ...[...(driveGrants ?? []), ...(openedWith ?? [])].find((driveGrant) =>
                                drivesEqual(driveGrant.permissionedDrive.drive, drive.targetDriveInfo)
                              )?.permissionedDrive,
                              drive: drive.targetDriveInfo,
                              permission: value,
                            },
                          },
                        ]);
                      } else {
                        onChange([
                          ...driveGrants.filter(
                            (driveGrant) =>
                              driveGrant.permissionedDrive.drive.alias !==
                                drive.targetDriveInfo.alias ||
                              driveGrant.permissionedDrive.drive.type !== drive.targetDriveInfo.type
                          ),
                        ]);
                      }
                    }}
                  />
                </div>
              );
            })}
        </div>
      ) : null}
    </>
  );
};

export default DrivePermissionSelector;
