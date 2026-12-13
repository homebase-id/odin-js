import { t } from '@homebase-id/common-app';
import { DriveSharingModel } from '@homebase-id/js-lib/core';

/** No model means Server Share, as every drive was before the models (odin-core docs/terminology.md); undefined for one it doesn't know. */
export const sharingModelLabel = (model: DriveSharingModel | null | undefined) =>
  !model || model === 'collaborative'
    ? t('Server Share')
    : model === 'private'
      ? t('Private (zero knowledge)')
      : model === 'selectiveShare'
        ? t('Private Share (zero knowledge)')
        : undefined;
