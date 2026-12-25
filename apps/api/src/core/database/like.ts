/** An ILIKE pattern that finds `text` anywhere, with its wildcards taken literally. */
export function likeTerm(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
