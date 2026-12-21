import {
  BLOG_POST_INFIITE_PAGE_SIZE,
  flattenInfinteData,
  LinkType,
  ThemeCoverSettings,
  ThemeLinksSettings,
  useBiography,
  useLinks,
  usePostsInfinite,
  useSiteData,
  useSocials,
} from '@homebase-id/common-app';
import {
  BuiltInProfiles,
  GetTargetDriveFromProfileId,
  SocialFields,
} from '@homebase-id/js-lib/profile';
import { HomePageConfig, PostContent } from '@homebase-id/js-lib/public';
import { EmbeddedThumb, HomebaseFile, TargetDrive } from '@homebase-id/js-lib/core';
import { cardPost, LOADED_POSTS, usePostHref } from './parts/posts';
import { useProfileCard } from './useProfileCard';
import { applyFields, readImageRef, readOwnPhoto } from './overrides';

export type CardImage = {
  fileId?: string;
  fileKey?: string;
  lastModified?: number;
  previewThumbnail?: EmbeddedThumb;
  targetDrive: TargetDrive;
  probablyEncrypted?: boolean;
};
// In app mode the app sends every image as a data URL; the page reads no drive
export type CardPhoto = CardImage | { src: string };
// style, icon and thumb: see parts/linkMark.ts; featured: the card's chosen featured link
export type CardLink = {
  id: string;
  text: string;
  target: string;
  style?: string;
  icon?: string;
  thumb?: CardPhoto;
  featured?: boolean;
};
// A header or text block the owner placed among the links; plain text
export type CardItem = { id: string; kind: 'header' | 'text'; text: string };
export const isCardItem = (entry: CardLink | CardItem): entry is CardItem => 'kind' in entry;
export type CardPost = {
  id: string;
  href: string;
  date: number;
  title?: string;
  excerpt?: string;
  minutes?: number;
  image?: CardPhoto;
};
export type CardAudience = { kind: 'public' | 'circle'; label?: string };
export type CardData = {
  odinId: string;
  firstName?: string;
  surName?: string;
  displayName?: string;
  headline?: string;
  bio?: string;
  photo?: CardPhoto;
  header?: CardPhoto;
  own?: CardPhoto;
  links: (CardLink | CardItem)[];
  socials: LinkType[];
  posts: CardPost[];
  audience?: CardAudience;
};

// the Homebase id social points at this very site, so a card has no use for it
export const cardSocials = (socials: LinkType[]) =>
  socials.filter((social) => social.link && social.type !== SocialFields.Homebase);

export const ownerName = ({ firstName, surName, displayName, odinId }: CardData) =>
  [firstName, surName].filter(Boolean).join(' ') || displayName || odinId;

export const useCardData = (): CardData | undefined => {
  const { data: siteData } = useSiteData();
  const { data: links } = useLinks();
  const { data: socials } = useSocials();
  const { data: biography } = useBiography();
  const { data: postPages } = usePostsInfinite({});
  const postHref = usePostHref();
  const { data: profileCard } = useProfileCard();

  if (!siteData) return undefined;
  const { owner, home } = siteData;
  // tagLine only exists on the Cover theme, headerImageKey on the tabs and Links themes
  const settings = home?.templateSettings as
    | (ThemeLinksSettings & Pick<ThemeCoverSettings, 'tagLine'>)
    | undefined;
  const odinId = window.location.hostname;
  const audience: CardAudience = profileCard
    ? { kind: profileCard.kind, label: profileCard.label }
    : { kind: 'public' };
  const ownPhoto = readOwnPhoto(profileCard?.overrides);
  const profileImage = (ref: { fileId: string; key: string } | undefined): CardImage | undefined =>
    ref && {
      fileId: ref.fileId,
      fileKey: ref.key,
      targetDrive: GetTargetDriveFromProfileId(BuiltInProfiles.StandardProfileId),
      probablyEncrypted: profileCard?.kind === 'circle',
    };

  const data: CardData = {
    odinId,
    firstName: owner?.firstName,
    surName: owner?.surName,
    displayName: owner?.displayName,
    headline: settings?.tagLine || owner?.status,
    bio: biography?.bioSummary?.body,
    photo: owner?.profileImageFileKey
      ? {
          fileId: owner.profileImageFileId,
          fileKey: owner.profileImageFileKey,
          lastModified: owner.profileImageLastModified,
          previewThumbnail: owner.profileImagePreviewThumbnail,
          targetDrive: GetTargetDriveFromProfileId(BuiltInProfiles.StandardProfileId),
        }
      : undefined,
    header: settings?.headerImageKey
      ? {
          fileId: settings.imageFileId,
          fileKey: settings.headerImageKey,
          lastModified: settings.imageLastModified,
          previewThumbnail: home?.headerPreviewThumbnail,
          targetDrive: HomePageConfig.HomepageTargetDrive,
        }
      : undefined,
    own: profileImage(ownPhoto),
    links: (links ?? []).map(({ id, text, target, style, icon, thumb }) => ({
      id,
      text,
      target,
      style,
      icon,
      thumb: profileImage(readImageRef(thumb)),
    })),
    socials: cardSocials(socials ?? []),
    posts: flattenInfinteData<HomebaseFile<PostContent>>(postPages, BLOG_POST_INFIITE_PAGE_SIZE)
      .slice(0, LOADED_POSTS)
      .map((post) => cardPost(post, postHref(post))),
    audience,
  };
  return applyFields(data, profileCard?.overrides, {
    name: owner?.nameId,
    statuses: settings?.tagLine ? undefined : owner?.statuses,
    bio: biography?.bioSummary?.id,
  });
};
