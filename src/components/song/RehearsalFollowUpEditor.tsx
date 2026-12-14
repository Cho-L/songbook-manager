import { useState } from "react";
import { Bookmark } from "lucide-react";
import { notify } from "../ui/feedback";
import {
  readBroadcastPrepPreferences,
  REHEARSAL_NOTE_MAX,
  removeRehearsalFollowUp,
  saveRehearsalFollowUp,
} from "../../utils/broadcastPrepPreferences";
import { getChromeCssVars } from "../../utils/color";

interface Props {
  ownerId: string;
  songId: string;
  backgroundColor: string;
}

export function RehearsalFollowUpEditor({ ownerId, songId, backgroundColor }: Props) {
  const [saved, setSaved] = useState(() => readBroadcastPrepPreferences(ownerId).followUps.find((item) => item.songId === songId));
  const [draft, setDraft] = useState(saved?.note ?? "");

  const [status, setStatus] = useState("");

  function resolve() {
    try {
      removeRehearsalFollowUp(ownerId, songId);
      setSaved(undefined);
      setStatus("해결했어요. 다시 추가하면 메모도 복원돼요.");
    } catch {
      notify("이 브라우저에서 표시를 해제하지 못했어요.", "error");
    }
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const [item] = saveRehearsalFollowUp(ownerId, songId, draft).followUps;
      setSaved(item);
      setDraft(item.note);
      setStatus("이 브라우저에 저장했어요.");
    } catch {
      notify("이 브라우저에 메모를 저장하지 못했어요.", "error");
    }
  }

  return (
    <details className="mb-2 max-w-md rounded-lg border px-3 text-sm"
      style={{
        ...getChromeCssVars(backgroundColor),
        backgroundColor: "var(--book-chrome-surface)",
        borderColor: "var(--book-chrome-border)",
        color: "var(--book-chrome-text)",
      } as React.CSSProperties}>
      <summary className="min-h-10 cursor-pointer rounded-md py-2.5 font-medium">
        <Bookmark className="mr-1.5 inline-block size-4 align-text-bottom" aria-hidden="true" />
        {saved ? "다시 확인할 곡에 추가됨" : "다시 확인할 곡으로 표시"}
      </summary>
      <form onSubmit={save} className="space-y-2.5 pb-3">
        <label className="block">
          <span className="mb-1 block text-xs" style={{ color: "var(--book-chrome-muted)" }}>리허설 메모 (선택)</span>
          <textarea rows={2} value={draft} onChange={(event) => { setDraft(event.target.value); setStatus(""); }} maxLength={REHEARSAL_NOTE_MAX}
            placeholder="예: 후렴부터 싱크가 밀림"
            className="book-input block w-full resize-y rounded-lg border bg-transparent px-2.5 py-2 text-sm"
            style={{ borderColor: "var(--book-chrome-border)" }} />
        </label>
        <button type="submit" className="inline-flex min-h-10 items-center rounded-lg border px-3 text-xs font-semibold"
          style={{ borderColor: "var(--book-chrome-border)", backgroundColor: "var(--book-chrome-surface)" }}>
          {saved ? "메모 저장" : "다시 확인 목록에 추가"}
        </button>
        {saved && <button type="button" onClick={resolve} className="ml-3 min-h-10 text-xs underline">
          해결 표시
        </button>}
        <p role="status" className="text-xs empty:hidden">{status}</p>
      </form>
    </details>
  );
}
