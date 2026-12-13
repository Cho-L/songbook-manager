import { useEffect, useRef, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { useImeSafeInput } from "../../hooks/useImeSafeInput";

interface Props {
  value: string;
  onChange: (text: string) => void;
  label: string;
  testId?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function QuickSearch({ value, onChange, label, testId, inputRef }: Props) {
  const input = useImeSafeInput(value, onChange);
  const localRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? localRef;

  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (event.key !== "/" || event.isComposing || event.defaultPrevented ||
          event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input, textarea, select, [role=textbox]"))) return;
      event.preventDefault();
      ref.current?.focus();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, [ref]);

  return (
    <div className="quick-search">
      <Search size={17} aria-hidden />
      <input type="search" ref={ref} data-testid={testId} value={input.value} {...input.inputProps}
        aria-keyshortcuts="/" aria-label={label} placeholder={label}
        enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
      {input.value ? (
        <button type="button" aria-label="검색어 지우기" onClick={() => { input.clear(); ref.current?.focus(); }}>
          <X size={16} aria-hidden />
        </button>
      ) : <kbd aria-hidden="true">/</kbd>}
    </div>
  );
}
