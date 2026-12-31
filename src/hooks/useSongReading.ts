import { useState } from "react";
import { parseReading, readingKey, type SongReading } from "../utils/songReading";
import { notify } from "../components/ui/feedback";

const defaults = { first: "songbook:reading-first", pron: "songbook:show-pron", trans: "songbook:show-translation" };

function load(key: string | null) {
  try {
    return {
      key, saved: key ? parseReading(localStorage.getItem(key)) : null,
      first: localStorage.getItem(defaults.first) === "1",
      pron: localStorage.getItem(defaults.pron) !== "0",
      trans: localStorage.getItem(defaults.trans) === "1",
    };
  } catch { return { key, saved: null, first: false, pron: true, trans: false }; }
}

export function useSongReading(userId: string | undefined, bookId: string | undefined, songId: string | undefined,
  size: number, focus: number) {
  const key = readingKey(userId, bookId, songId);
  const [state, setState] = useState(() => load(key));
  if (state.key !== key) setState(load(key));
  const current = state.saved ?? { size, focus, first: state.first, pron: state.pron, trans: state.trans };

  function save(value: SongReading | null) {
    if (!key) return;
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
      setState(value ? { ...state, saved: value } : load(key));
    } catch {
      notify("이 브라우저에 곡 설정을 저장하지 못했어요. 저장 공간을 확인해 주세요.", "error");
    }
  }

  function toggle(track: keyof typeof defaults) {
    const enabled = !current[track];
    if (state.saved) return save({ ...current, [track]: enabled });
    setState({ ...state, [track]: enabled });
    try { localStorage.setItem(defaults[track], enabled ? "1" : "0"); } catch { /* session only */ }
  }

  return {
    ...current, available: !!key, pinned: !!state.saved,
    togglePin: () => save(state.saved ? null : current),
    resize: (n: number, focused = false) => save({ ...current, [focused ? "focus" : "size"]: n }),
    toggleFirst: () => toggle("first"),
    togglePron: () => toggle("pron"),
    toggleTrans: () => toggle("trans"),
  };
}
