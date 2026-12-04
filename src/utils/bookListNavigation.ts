/** Return to this book's list with the filters it had when the song was opened. */
export function bookListTarget(ownerId: string | undefined, state: unknown) {
  const origin = state as { bookListOwner?: unknown; bookListSearch?: unknown } | null;
  const search = origin?.bookListOwner === ownerId && typeof origin?.bookListSearch === "string"
    ? origin.bookListSearch
    : "";
  return { pathname: `/books/${encodeURIComponent(ownerId ?? "")}`, search };
}
