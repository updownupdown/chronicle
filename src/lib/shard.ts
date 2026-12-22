/** Picture credits are split into this many small files, so opening one card fetches only a few of them. */
export const CREDIT_FILES = 48;

/** Which credits file holds a card. Used by the build that writes them and the app that reads them. */
export function creditFile(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `credits/${h % CREDIT_FILES}.json`;
}
