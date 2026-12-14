/** Suggestions while typing #tag or @person: the exact name first, archived ones last. */
export function suggestionOrder<T extends { name: string; archived?: boolean }>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  const rank = (i: T) => (q && i.name.toLowerCase() === q ? 0 : i.archived ? 2 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b));
}
