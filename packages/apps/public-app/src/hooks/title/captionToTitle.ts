const MAX_TITLE_LENGTH = 60;

/** A post's caption as a one-line title: cut at a word, with an ellipsis, as the server does */
export const captionToTitle = (caption: string | undefined) => {
  const line = (caption ?? '').replace(/\s+/g, ' ').trim();
  const chars = [...line];
  if (chars.length <= MAX_TITLE_LENGTH) return line;

  const cut = chars.slice(0, MAX_TITLE_LENGTH - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > MAX_TITLE_LENGTH / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};
