import { useSiteData } from '@homebase-id/common-app';
import { bannerOf, photoOf } from '../cards/ownPictures';

export const usePhotoSource = () => {
  const photo = photoOf(useSiteData().data?.owner);
  return photo?.fileId ? photo : undefined;
};

export const useBannerSource = () => {
  const banner = bannerOf(useSiteData().data?.home);
  return banner?.fileId ? banner : undefined;
};

/** Whether a picture the format names is there: the owner may have no banner or photo, a wallpaper always is */
export const useHasPicture = () => {
  const photo = usePhotoSource();
  const banner = useBannerSource();
  return (name: string) => (name === 'photo' ? !!photo : name !== 'banner' || !!banner);
};
