export const hostName = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '').split('.')[0];
  } catch {
    return '';
  }
};

/** Where a social link goes, for one that shows only its icon */
export const socialLabel = ({ type, link }: { type?: string; link: string }) =>
  type === 'dotyouid' ? 'Homebase' : type || hostName(link) || link;
