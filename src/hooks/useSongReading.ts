import { useEffect, useState } from "react";
import { readSetting, readingDefaults, readingEvent, readingKey, writeReading, type ReadingChange, type SongReading } from "../utils/songReading";
import { notify } from "../components/ui/feedback";

export function useReadingRevision(key?: string | null) {
  const [revision, bump] = useState(0);
  useEffect(() => {
    // Batch book-wide refreshes during multi-song imports.
    let frame = 0;
    const refresh = () => {
      if (key) return bump(n => n + 1);
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        bump(n => n + 1);
      });
    };
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === key || (!key && event.key.startsWith("songbook:reading:v1:"))) refresh();
    };
    window.addEventListener("storage", storage);
    window.addEventListener(readingEvent, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("storage", storage);
      window.removeEventListener(readingEvent, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [key]);
  return revision;
}

function load(key: string | null, revision: number) {
  return { key, revision, saved: readSetting(key), draft: {} as Partial<SongReading> };
}

export function useSongReading(userId: string | undefined, bookId: string | undefined, songId: string | undefined,
  size: number, focus: number) {
  const key = readingKey(userId, bookId, songId);
  const revision = useReadingRevision(key);
  const [defaults] = useState(readingDefaults);
  const [state, setState] = useState(() => load(key, revision));
  if (state.key !== key) setState(load(key, revision));
  else if (state.revision !== revision) {
    const next = load(key, revision);
    setState(!next.saved && !state.saved ? { ...state, revision } : next);
  }
  const current = state.saved ?? { size, focus, ...defaults, ...state.draft };

  async function save(change: ReadingChange) {
    if (!key) return;
    try {
      if (!await writeReading(key, change)) {
        setState(old => old.key === key ? load(key, old.revision) : old);
        notify("다른 탭에서 변경한 설정을 불러왔어요. 다시 확인해 주세요.", "error");
      }
    } catch {
      notify("이 브라우저에 곡 설정을 저장하지 못했어요. 저장 공간을 확인해 주세요.", "error");
    }
  }

  function edit(fields: Partial<SongReading>) {
    if (state.saved) return void save({ type: "patch", fields });
    setState(old => ({ ...old, draft: { ...old.draft, ...fields } }));
    // Keep the existing browser-wide defaults for viewers without an owner profile.
    if (!key) {
      try {
        if (fields.pron !== undefined) localStorage.setItem("songbook:show-pron", fields.pron ? "1" : "0");
        if (fields.trans !== undefined) localStorage.setItem("songbook:show-translation", fields.trans ? "1" : "0");
        if (fields.first !== undefined) localStorage.setItem("songbook:reading-first", fields.first ? "1" : "0");
      } catch { /* Session only. */ }
    }
  }

  return {
    ...current, available: !!key, pinned: !!state.saved,
    togglePin: () => save(state.saved ? { type: "remove", expected: state.saved } : { type: "create", value: current }),
    resize: (delta: -1 | 1, focused = false) => {
      const field = focused ? "focus" : "size";
      if (state.saved) return void save({ type: "resize", field, delta });
      setState(old => {
        const value = (old.draft[field] ?? current[field]) + delta;
        return { ...old, draft: { ...old.draft, [field]: Math.min(3, Math.max(0, value)) } };
      });
    },
    toggleFirst: () => edit({ first: !current.first }),
    togglePron: () => edit({ pron: !current.pron }),
    toggleTrans: () => edit({ trans: !current.trans }),
  };
}
