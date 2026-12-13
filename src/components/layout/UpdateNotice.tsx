import { useEffect, useId, useRef } from "react";
import { ChevronDown, Megaphone, X } from "lucide-react";
import { releaseNotes } from "../../data/releaseNotes";

import "./UpdateNotice.css";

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
    <ul className="notice-changes">
      {changes.map(({ title, description }, index) => (
        <li key={title}>
          <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          <div>
            <strong>{title}</strong>
            <p>{description}</p>
          </div>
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

  function resetHistory() {
    const panel = dialogRef.current?.querySelector(".notice-body");
    if (panel) {
      panel.querySelectorAll("details").forEach((item) => { item.open = false; });
      panel.scrollTop = 0;
    }
  }

  function open() {
    automatic.current = false;
    if (!dialogRef.current?.open) {
      dialogRef.current?.showModal();
      resetHistory();
    }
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
        className="update-notice"
      >
        <header>
          <Megaphone size={20} aria-hidden="true" />
          <h2 id={headingId}>업데이트 소식</h2>
          <button type="button" aria-label="닫기" onClick={() => dialogRef.current?.close()}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="notice-body" tabIndex={0} role="region" aria-label="업데이트 내역">
          <section>
            <div className="flex items-center gap-3">
              <span className="notice-badge">최신</span>
              <time dateTime={latest.date}>{latest.date.replaceAll("-", ".")}</time>
            </div>
            <h3>{latest.title}</h3>
            <Changes changes={latest.changes} />
          </section>
          {previous.length > 0 && (
            <section className="notice-history">
              <h3>이전 업데이트</h3>
              {previous.map(({ version, date, title, changes }) => (
                <details key={version}>
                  <summary>
                    <time dateTime={date}>{date.replaceAll("-", ".")}</time>
                    <span>{title}</span>
                    <ChevronDown size={20} aria-hidden="true" />
                  </summary>
                  <Changes changes={changes} />
                </details>
              ))}
            </section>
          )}
        </div>
      </dialog>
    </>
  );
}
