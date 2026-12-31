import { type ImageProps, type ThemeLinksSettings, useSiteData } from '@homebase-id/common-app';
import { BuiltInProfiles, GetTargetDriveFromProfileId } from '@homebase-id/js-lib/profile';
import { HomePageConfig } from '@homebase-id/js-lib/public';
import { WALLPAPERS } from '../cards/wallpapers';

type Source = Pick<
  ImageProps,
  'fileId' | 'fileKey' | 'lastModified' | 'previewThumbnail' | 'targetDrive'
>;

export const usePhotoSource = (): Source | undefined => {
  const { owner } = useSiteData().data ?? {};
  return owner?.profileImageFileId && owner.profileImageFileKey
    ? {
        fileId: owner.profileImageFileId,
        fileKey: owner.profileImageFileKey,
        lastModified: owner.profileImageLastModified,
        previewThumbnail: owner.profileImagePreviewThumbnail,
        targetDrive: GetTargetDriveFromProfileId(BuiltInProfiles.StandardProfileId),
      }
    : undefined;
};

export const useBannerSource = (): Source | undefined => {
  const { home } = useSiteData().data ?? {};
  const settings = home?.templateSettings as ThemeLinksSettings | undefined;
  return settings?.imageFileId && settings.headerImageKey
    ? {
        fileId: settings.imageFileId,
        fileKey: settings.headerImageKey,
        lastModified: settings.imageLastModified,
        previewThumbnail: home?.headerPreviewThumbnail,
        targetDrive: HomePageConfig.HomepageTargetDrive,
      }
    : undefined;
};

/** Whether a picture the format names is there: the owner may have no banner or photo */
export const useHasPicture = () => {
  const photo = usePhotoSource();
  const banner = useBannerSource();
  return (name: string) =>
    name === 'photo'
      ? !!photo
      : name === 'banner'
        ? !!banner
        : WALLPAPERS.some((w) => w.id === name);
};
