import { ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ActionButton,
  ActionButtonState,
  DialogWrapper,
  t,
  usePortal,
  ErrorNotification,
} from '@homebase-id/common-app';

import PermissionSelector from '../../Form/PermissionSelector';
import { PermissionSet } from '@homebase-id/js-lib/core';
import { Arrow } from '@homebase-id/common-app/icons';

const PermissionSelectorDialog = ({
  title,
  isOpen,

  defaultValue,
  error,
  confirmState,

  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  isOpen: boolean;

  defaultValue: PermissionSet;
  error: unknown;
  confirmState?: ActionButtonState;

  onConfirm: (permissionSet: PermissionSet) => void;
  onCancel: () => void;
  /** Shown between the permissions and the buttons, inside the form */
  children?: ReactNode;
}) => {
  const target = usePortal('modal-container');

  const [permissionSet, setPermissionSet] = useState<PermissionSet>(defaultValue);

  if (!isOpen) {
    return null;
  }

  const dialog = (
    <DialogWrapper title={title} onClose={onCancel}>
      <ErrorNotification error={error} />
      <>
        <form
          onSubmit={async (e) => {
            e.preventDefault();

            onConfirm({ ...permissionSet });
          }}
        >
          <PermissionSelector
            type="app"
            permissionSet={permissionSet}
            onChange={setPermissionSet}
          />
          {children}

          <div className="flex flex-col gap-2 py-3 sm:flex-row-reverse">
            <ActionButton icon={Arrow} state={confirmState}>
              {t('Save')}
            </ActionButton>
            <ActionButton type="secondary" onClick={onCancel}>
              {t('Cancel')}
            </ActionButton>
          </div>
        </form>
      </>
    </DialogWrapper>
  );

  return createPortal(dialog, target);
};

export default PermissionSelectorDialog;
