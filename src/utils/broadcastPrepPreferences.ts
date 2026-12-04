import { cleanProfileName, PROFILE_NAME_MAX } from "../types/overlay";
import { sanitizeStudioConfig, toStoredConfig, type StudioConfig } from "./overlayStudio";

export const BROADCAST_PRESET_LIMIT = 8;
const RECENT_LIMIT = 3;

export interface BroadcastPrepPreset {
  id: string;
  name: string;
  config: StudioConfig;
}

export interface RecentRehearsal {
  kind: "song" | "playlist";
  id: string;
}

export interface BroadcastPrepPreferences {
  presets: BroadcastPrepPreset[];
  recent: RecentRehearsal[];
}

export function broadcastPrepPreferencesKey(ownerId: string): string {
  return `songbook:broadcast-prep:${ownerId}`;
}

export function readBroadcastPrepPreferences(ownerId: string): BroadcastPrepPreferences {
  const preferences: BroadcastPrepPreferences = { presets: [], recent: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(broadcastPrepPreferencesKey(ownerId)) ?? "{}");
    if (Array.isArray(raw?.presets)) {
      for (const preset of raw.presets.slice(0, BROADCAST_PRESET_LIMIT)) {
        if (typeof preset?.id !== "string" || typeof preset.name !== "string" || !preset.name.trim()
          || !preset.config || typeof preset.config !== "object" || Array.isArray(preset.config)
          || preferences.presets.some((item) => item.id === preset.id)) continue;
        preferences.presets.push({ id: preset.id, name: cleanProfileName(preset.name), config: sanitizeStudioConfig("lyrics", preset.config) });
      }
    }
    if (Array.isArray(raw?.recent)) {
      for (const item of raw.recent.slice(0, RECENT_LIMIT)) {
        if ((item?.kind !== "song" && item?.kind !== "playlist") || typeof item.id !== "string"
          || !item.id || preferences.recent.some((saved) => saved.kind === item.kind && saved.id === item.id)) continue;
        preferences.recent.push({ kind: item.kind, id: item.id });
      }
    }
  } catch {
    // An unavailable or malformed local record should not block preparation.
  }
  return preferences;
}

function update(ownerId: string, change: (preferences: BroadcastPrepPreferences) => BroadcastPrepPreferences) {
  const next = change(readBroadcastPrepPreferences(ownerId));
  const stored = { ...next, presets: next.presets.map((preset) => ({ ...preset, config: toStoredConfig(preset.config) })) };
  localStorage.setItem(broadcastPrepPreferencesKey(ownerId), JSON.stringify(stored));
  return next;
}

export function saveBroadcastPrepPreset(ownerId: string, name: string, config: StudioConfig) {
  if (!name.trim() || name.trim().length > PROFILE_NAME_MAX) throw new Error("설정 이름을 확인해 주세요.");
  const clean = cleanProfileName(name);
  return update(ownerId, (preferences) => {
    if (preferences.presets.some((preset) => preset.name.toLowerCase() === clean.toLowerCase())) throw new Error("같은 이름의 설정이 있어요.");
    if (preferences.presets.length >= BROADCAST_PRESET_LIMIT) throw new Error(`설정은 최대 ${BROADCAST_PRESET_LIMIT}개까지 저장할 수 있어요.`);
    const preset = { id: crypto.randomUUID(), name: clean, config };
    return { ...preferences, presets: [...preferences.presets, preset] };
  });
}

export function deleteBroadcastPrepPreset(ownerId: string, presetId: string) {
  return update(ownerId, (preferences) => ({ ...preferences, presets: preferences.presets.filter((preset) => preset.id !== presetId) }));
}

export function rememberBroadcastPrepRehearsal(ownerId: string, item: RecentRehearsal) {
  return update(ownerId, (preferences) => ({
    ...preferences,
    recent: [item, ...preferences.recent.filter((saved) => saved.kind !== item.kind || saved.id !== item.id)].slice(0, RECENT_LIMIT),
  }));
}
