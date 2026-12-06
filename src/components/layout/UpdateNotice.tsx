import { useEffect, useId, useRef } from "react";
import { Megaphone } from "lucide-react";
import { releaseNotes } from "../../data/releaseNotes";

const STORAGE_KEY = "songbook:read-update-version";
const [latest, ...previous] = releaseNotes;
let readInPage = 0;

function readVersion() {
  try {
    const stored = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isSafeInteger(stored) ? Math.max(stored, readInPage) : readInPage;
  } catch {
    return readInPage;
  }
}

function markRead() {
  readInPage = Math.max(readVersion(), latest.version);
  try {
    localStorage.setItem(STORAGE_KEY, String(readInPage));
  } catch {
    // The current tab still remembers that the notice was read.
  }
}

function Changes({ changes }: { changes: (typeof latest)["changes"] }) {
  return (
    <ul className="mt-4 space-y-4">
      {changes.map(({ title, description }) => (
        <li key={title}>
          <p className="font-semibold text-[#352134]">{title}</p>
          <p className="mt-1 text-sm leading-relaxed text-[#674b60]">{description}</p>
        </li>
      ))}
    </ul>
  );
}

export function UpdateNotice({ className }: { className: string }) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const automatic = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open && readVersion() < latest.version) {
      automatic.current = true;
      dialog.showModal();
    }
    function syncRead(event: StorageEvent) {
      if (event.key === STORAGE_KEY && automatic.current && readVersion() >= latest.version) dialog?.close();
    }
    window.addEventListener("storage", syncRead);
    return () => window.removeEventListener("storage", syncRead);
  }, []);

  function open() {
    automatic.current = false;
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }

  return (
    <>
      <button type="button" ref={triggerRef} onClick={open} aria-haspopup="dialog" className={className}>
        <Megaphone className="size-4 shrink-0" aria-hidden="true" /> 업데이트 소식
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        onClose={() => {
          automatic.current = false;
          markRead();
          triggerRef.current?.focus({ preventScroll: true });
        }}
        className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#dfcbd7] bg-[#fff8fc] p-0 text-[#352134] shadow-xl backdrop:bg-[#241324]/60"
      >
        <div className="p-5 sm:p-7">
          <p className="text-sm font-medium text-[#73375e]">업데이트 소식</p>
          <h2 id={headingId} className="mt-1 text-xl font-bold">{latest.title}</h2>
          <Changes changes={latest.changes} />
          {previous.map(({ version, title, changes }) => (
            <details key={version} className="mt-5 border-t border-[#dfcbd7] pt-3">
              <summary className="cursor-pointer text-sm font-medium text-[#73375e]">{title}</summary>
              <Changes changes={changes} />
            </details>
          ))}
          <form method="dialog" className="mt-6 flex justify-end">
            <button type="submit" className="min-h-11 rounded-full bg-[#73375e] px-5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#73375e]">
              닫기
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
