import type { ThemeLinksSettings, useSiteData } from '@homebase-id/common-app';
import { BuiltInProfiles, GetTargetDriveFromProfileId } from '@homebase-id/js-lib/profile';
import { HomePageConfig } from '@homebase-id/js-lib/public';

type SiteData = NonNullable<ReturnType<typeof useSiteData>['data']>;

export const photoOf = (owner: SiteData['owner'] | undefined) =>
  owner?.profileImageFileKey
    ? {
        fileId: owner.profileImageFileId,
        fileKey: owner.profileImageFileKey,
        lastModified: owner.profileImageLastModified,
        previewThumbnail: owner.profileImagePreviewThumbnail,
        targetDrive: GetTargetDriveFromProfileId(BuiltInProfiles.StandardProfileId),
      }
    : undefined;

export const bannerOf = (home: SiteData['home'] | undefined) => {
  // headerImageKey only exists on the tabs and Links themes
  const settings = home?.templateSettings as ThemeLinksSettings | undefined;
  return settings?.headerImageKey
    ? {
        fileId: settings.imageFileId,
        fileKey: settings.headerImageKey,
        lastModified: settings.imageLastModified,
        previewThumbnail: home?.headerPreviewThumbnail,
        targetDrive: HomePageConfig.HomepageTargetDrive,
      }
    : undefined;
};
