// Directory curation only. Direct book links and ownership are independent.
export function listedBook(title: string, songCount: number) {
  return songCount > 0 && title.normalize("NFKC").replace(/\s+/g,"").toLowerCase() !== "test용노래책";
}
