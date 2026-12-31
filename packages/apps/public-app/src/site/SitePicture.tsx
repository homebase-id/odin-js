import { Image } from '@homebase-id/common-app';
import { wallpaperUrl } from '../cards/wallpapers';
import { useBannerSource, usePhotoSource } from './sitePictures';

export const SitePicture = ({
  name,
  alt,
  fit,
  className,
}: {
  name: string;
  alt: string;
  fit?: 'cover';
  className?: string;
}) => {
  const photo = usePhotoSource();
  const banner = useBannerSource();
  if (name !== 'photo' && name !== 'banner')
    return (
      <img
        src={wallpaperUrl(name)}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={`${fit ? 'object-cover' : ''} ${className ?? ''}`}
      />
    );
  const source = name === 'photo' ? photo : banner;
  return source ? <Image {...source} alt={alt} fit={fit} className={className} /> : null;
};
