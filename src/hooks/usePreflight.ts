import { useEffect, useMemo, useState } from "react";
import { adminOverlayConfigs } from "../services/overlayConfigRepository";
import type { Song } from "../types/song";
import type { StudioConfig } from "../utils/overlayStudio";
import { preflight } from "../utils/preflight";

export function useLyricsDesignStatus(owner?: string) {
  const [saved, setSaved] = useState<{owner: string; pending?: boolean; config: StudioConfig | null | "error"}>();
  useEffect(() => {
    if (!owner) return;
    let version = 0;
    function refresh() {
      if (!owner) return;
      const book = owner;
      const id = ++version;
      void adminOverlayConfigs.load(book, "lyrics").then(
        data => { if (version === id) setSaved({owner: book, pending: !!data.pending, config: data.config}); },
        () => { if (version === id) setSaved({owner: book, config: "error"}); },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => { version++; window.removeEventListener("focus", refresh); };
  }, [owner]);
  return saved && saved.owner === owner ? saved : undefined;
}

export function useSavedLyricsDesign(owner?: string) {
  return useLyricsDesignStatus(owner)?.config;
}

// An external accompaniment is a manual decision for this view, never inferred from a missing video.
export function usePreflight(config?: StudioConfig | null | "error") {
  const [confirmed, setConfirmed] = useState(new Set<string>());
  const settings = config && config !== "error" ? config.overlay : undefined;
  const inspect = useMemo(() => createInspector(settings, confirmed), [settings, confirmed]);
  function toggle(song: Song) {
    const key = song.ownerId + ":" + song.id;
    setConfirmed(old => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }
  return { inspect, toggle };
}

// Queue polling should not parse the same song on each render.
function createInspector(settings: StudioConfig["overlay"] | undefined, confirmed: ReadonlySet<string>) {
  const cache = new WeakMap<Song, ReturnType<typeof preflight>>();
  return (song: Song) => {
    const hit = cache.get(song);
    if (hit) return hit;
    const result = preflight(song, settings, confirmed.has(song.ownerId + ":" + song.id));
    cache.set(song, result);
    return result;
  };
}
