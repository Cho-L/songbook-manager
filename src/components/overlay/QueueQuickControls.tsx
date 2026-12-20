import type { StudioBox } from "../../utils/overlayStudio";
import type { QueueOverlaySettings } from "../../utils/queueOverlay";
import { queueLayout, queueLayouts, queuePalettes } from "../../utils/queuePresets";

export function QueueQuickControls({ settings, box, change }: {
  settings: QueueOverlaySettings;
  box: StudioBox;
  change: (patch: Partial<QueueOverlaySettings>) => void;
}) {
  const layouts = queueLayouts.map(layout => ({ ...queueLayout(layout, box, settings), label: layout.label }));
  const matches = (patch: Partial<QueueOverlaySettings>) =>
    (Object.keys(patch) as (keyof QueueOverlaySettings)[]).every(key => settings[key] === patch[key]);
  return <fieldset className="rounded-xl border p-3" style={{borderColor:"var(--book-chrome-border, #ffffff24)"}}>
    <legend className="px-1 font-semibold">빠른 대기열 디자인</legend>
    <div role="group" aria-label="대기열 배치" className="grid grid-cols-3 gap-1.5">
      {layouts.map(({label, patch}) =>
        <button key={label} type="button" aria-pressed={matches(patch)} disabled={!settings.sn}
          className="rounded-xl border border-white/20 py-3 text-xs font-semibold aria-pressed:border-violet-200 aria-pressed:bg-violet-200 aria-pressed:text-slate-950 disabled:opacity-50"
          onClick={() => change(patch)}>
          {label}
          <span className="mt-1 block text-[11px] font-normal">{patch.n}곡 · {patch.fs}px</span>
        </button>)}
    </div>
    <div role="group" aria-label="대기열 색상" className="mt-2 grid grid-cols-3 gap-1.5">
      {queuePalettes.map(({label, patch}) =>
        <button key={label} type="button" aria-pressed={matches(patch)}
          className="rounded-xl border border-transparent py-3 text-xs font-semibold aria-pressed:ring-2 aria-pressed:ring-inset"
          style={{background:patch.bgc,color:patch.tc,"--tw-ring-color":patch.ac} as React.CSSProperties}
          onClick={() => change(patch)}>
          <span aria-hidden="true" style={{color:patch.ac}}>{matches(patch) ? "✓" : "●"} </span>{label}
        </button>)}
    </div>
    <p className="mt-2 text-xs leading-relaxed">
      {settings.sn ? "배치는 곡 수·글자 크기·굵기·간격을, 색상은 글자색·강조색·배경색과 불투명도를 바꿔요." :
        "배치를 고르려면 아래에서 다음 곡(대기 목록)을 켜세요."}
      {" "}신청자 표시 설정은 그대로예요. 미리보기 확인 후 저장하세요.
    </p>
    {settings.sn && layouts.some(l => l.tooSmall && matches(l.patch)) &&
      <p role="status" className="mt-2 text-xs">곡이 잘릴 수 있어요. 표시할 곡 수를 줄이거나 화면 크기를 늘려 주세요.</p>}
  </fieldset>;
}
