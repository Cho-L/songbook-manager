export const trackLabels = { original: "원문", pron: "한글 발음", trans: "한국어 번역" };
export type Track = keyof typeof trackLabels;
export type TrackStyle = {
  id: Track;
  visible: boolean;
  size: number;
  color: string;
  weight: number;
};

export const trackPresets = {
  equal: ["원문 + 발음 · 같은 크기", "original", "pron"],
  triple: ["번역 + 발음 + 원문", "trans", "pron", "original"],
  translated: ["번역 + 원문", "trans", "original"],
  original: ["원문만", "original"],
  pron: ["한글 발음만", "pron"],
  trans: ["한국어 번역만", "trans"],
} as const;
export type TrackPreset = keyof typeof trackPresets;

export function presetTracks(preset: TrackPreset): TrackStyle[] {
  const [, ...active] = trackPresets[preset];
  const ids = Object.keys(trackLabels) as Track[];
  const order = [...new Set([...active, ...ids])];
  return order.map((id, i) => ({
    id, visible: i < active.length,
    size: preset === "triple" && id !== "pron" ? 80 : 100,
    color: "", weight: preset === "triple" && id !== "pron" ? 500 : 700,
  }));
}

// Three ordered, validated entries keep portable URLs short. Empty means legacy layout.
export function encodeTracks(rows: TrackStyle[]) {
  return rows.map(({ id, visible, size, color, weight }) =>
    [id, Number(visible), size, color, weight].join(".")).join("~");
}

export function decodeTracks(value: unknown): TrackStyle[] | null {
  if (typeof value !== "string" || !value || value.length > 100) return null;
  const rows: TrackStyle[] = [];
  for (const entry of value.split("~")) {
    const match = /^(original|pron|trans)\.([01])\.(\d{2,3})\.([a-fA-F0-9]{6}|)\.([4-9]00)$/.exec(entry);
    if (!match) return null;
    const [, id, visible, size, color, weight] = match;
    if (rows.some((r) => r.id === id) || +size < 40 || +size > 150) return null;
    rows.push({ id: id as Track, visible: visible === "1", size: +size, color, weight: +weight });
  }
  return rows.length === 3 && rows.some((r) => r.visible) ? rows : null;
}

export function captionRows(rows: TrackStyle[], state: { lines: string[]; pron?: string[]; trans?: string[] }, i: number) {
  const original = state.lines[i];
  if (typeof original !== "string" || !original.trim()) return [];
  return rows.flatMap((row) => {
    if (!row.visible) return [];
    const values = row.id === "original" ? state.lines : state[row.id];
    const text = Array.isArray(values) && values.length === state.lines.length ? values[i] : null;
    return typeof text === "string" && text.trim() ? [{ ...row, text }] : [];
  });
}

export function highlightedTrack(rows: TrackStyle[]) {
  const visible = rows.filter((row) => row.visible);
  return visible.find((row) => row.id === "pron")?.id ?? visible[0]?.id;
}
