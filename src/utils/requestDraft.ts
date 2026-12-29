import type { RequestSettings } from "./songRequest";

export type SettingsEdit = { base: RequestSettings; value: RequestSettings };

export function sameSettings(a: RequestSettings, b: RequestSettings) {
  return a.accepting === b.accepting && a.maxQueue === b.maxQueue && a.perUserMax === b.perUserMax;
}

// Keep a baseline only during an edit. Idle screens always follow the latest poll.
export function editSettings(current: RequestSettings, edit: SettingsEdit | null, changes: Partial<RequestSettings>): SettingsEdit | null {
  const base = edit?.base ?? current;
  const value = { ...(edit?.value ?? current), ...changes };
  return sameSettings(value,current) || sameSettings(value,base) ? null : {base,value};
}
