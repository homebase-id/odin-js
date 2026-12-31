/** The file of the active free page, when the active site is one: the server sends it at `/` itself */
export const publicPageOf = (site: unknown): string | undefined => {
  const { kind, fileId } = (site ?? {}) as { kind?: unknown; fileId?: unknown };
  return kind === 'page' && typeof fileId === 'string' ? fileId : undefined;
};
