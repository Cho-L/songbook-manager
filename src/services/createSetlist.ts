import { playlistRepository } from "./playlistRepository";

export async function createSetlist(book: string, name: string, ids: string[]) {
  if (!ids.length) throw new Error("Empty setlist");
  const created = await playlistRepository.create(book, name);
  try {
    await playlistRepository.reorder(created.id, [...new Set(ids)]);
    return created;
  } catch (error) {
    // Only roll back the playlist created by this action.
    await playlistRepository.remove(created.id).catch(() => undefined);
    throw error;
  }
}
