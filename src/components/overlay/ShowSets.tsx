import { finishStyle } from "../../utils/studioFinish";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, Layers, RotateCcw, X } from "lucide-react";
import { cleanProfileName, PROFILE_NAME_MAX } from "../../types/overlay";
import { KIND_LABEL, OVERLAY_KINDS, recommendedSize, type OverlayKind, type StudioConfig } from "../../utils/overlayStudio";
import { loadShowSet, saveShowSet, type SaveResult } from "../../services/overlayConfigRepository";
import { useBookDesign } from "../../hooks/useBookDesign";
import { brandKit } from "../../utils/brandKit";
import { brandSet, keepBroadcastOptions, looks, scenes, parseSet, readSets, setKey, storedSet, styleSet, writeSets, type NamedSet, type ShowSet } from "../../utils/obsSets";
import "./ShowSets.css";

interface Props {
  book: string;
  kind: OverlayKind;
  preview: (config: StudioConfig) => ReactNode;
  applied: (config: StudioConfig, result: SaveResult) => void;
}

function Monitor({ config, children }: { config: StudioConfig; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const { w, h } = config.box;
  const scale = Math.min(width/w, 370/h);
  return <div className="show-monitor" ref={ref}>
    <div style={{ width: w*scale, height: h*scale }}>
      <div style={{ width: w, height: h, position: "relative", transformOrigin: "top left", transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  </div>;
}

function Library({ book, kind, applied, preview, close }: Props & { close: () => void }) {
  const { design, loading, error } = useBookDesign(book);
  const kit = !loading && !error ? brandKit(design) : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState<ShowSet>();
  const [previous, setPrevious] = useState<ShowSet | null>(null);
  const [presets, setPresets] = useState<NamedSet[]>([]);
  const [selection, select] = useState("current");
  const [tab, setTab] = useState<OverlayKind>(kind);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [compare,setCompare] = useState(false);
  const [remove, setRemove] = useState(false);
  const undoKey = setKey(book) + ":previous";

  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    void loadShowSet(book).then(current => {
      if (!active) return;
      setPresets(readSets(book));
      setPrevious(parseSet(JSON.parse(localStorage.getItem(undoKey) ?? "null")));
      setBase(current);
    }).catch(() => {
      if (active) setMessage("설정을 읽지 못했어요. 연결과 브라우저 저장 공간을 확인한 뒤 다시 열어 주세요.");
    });
    return () => { active = false; };
  }, [book, undoKey]);

  const choices = base ? [
    { id: "current", name: "현재 설정", configs: base },
    ...(kit ? [{ id: "book", name: "내 노래책 디자인", configs: brandSet(base,kit) }] : []),
    ...[...scenes,...looks].map(look => ({ id: look.image, name: look.name, configs: styleSet(base, look) })),
    ...presets.map(p => ({ ...p, id: "my-" + p.name })),
    ...(previous ? [{ id: "previous", name: "적용 전 설정", configs: previous }] : []),
  ] : [];
  const choice = choices.find(c => c.id === selection);
  const next = base && choice && keepBroadcastOptions(choice.configs, base);
  const changed = base && next && JSON.stringify(storedSet(next)) !== JSON.stringify(storedSet(base));

  function choose(id: string) {
    setCompare(false);
    select(id);
    setRemove(false);
    setMessage("");
  }

  function editLibrary(deleting: boolean) {
    if (!next || !choice || compare) return;
    const label = cleanProfileName(name);
    try {
      const list = readSets(book);
      if (!deleting && list.some(p => p.name.toLowerCase() === label.toLowerCase())) {
        setMessage("이미 있는 이름이에요. 다른 이름으로 저장하세요.");
        return;
      }
      const updated = deleting ? list.filter(p => p.name !== choice.name) : [...list, { name: label, configs: next }];
      writeSets(book, updated);
      setPresets(updated);
      setName("");
      choose(deleting ? "current" : "my-" + label);
      setMessage(deleting ? "이 브라우저에서 삭제했어요." : "이 브라우저에 보관했어요. 방송 화면은 바뀌지 않았어요.");
    } catch {
      setMessage("보관함을 변경할 수 없어요. 브라우저 저장 공간을 확인하세요.");
    }
  }

  async function apply() {
    if (!base || !next || !changed || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const latest = await loadShowSet(book);
      if (JSON.stringify(storedSet(latest)) !== JSON.stringify(storedSet(base))) {
        setMessage("저장된 설정이 달라졌어요. 창을 닫고 다시 열어 확인해 주세요.");
        return;
      }
      const result = await saveShowSet(book, next);
      setPrevious(base);
      setBase(next);
      choose("current");
      applied(next[kind], result);
      const status = result.source === "server" ? "세 화면을 저장했어요. 연결형 OBS 주소에는 보통 15초 안에 반영돼요." : "이 브라우저에서만 적용했어요.";
      try {
        localStorage.setItem(undoKey, JSON.stringify(storedSet(base)));
        setMessage(status);
      } catch {
        setMessage(status + " 저장 공간이 부족해 이 창을 닫으면 되돌리기 기록이 사라져요.");
      }
    } catch {
      setMessage("적용을 확인하지 못했어요. 연결을 확인하고 다시 열어 저장 상태를 확인하세요.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog className="show-dialog" ref={dialog} aria-labelledby="sets-title" onClose={close}
    onCancel={e => { if (busy) e.preventDefault(); }}>
    <div className="show-top"><h2 id="sets-title">방송 프리셋</h2>
      <button aria-label="프리셋 닫기" disabled={busy} onClick={() => dialog.current?.close()}><X size={20}/></button>
    </div>
    {next && choice ? <fieldset disabled={busy} className="show-layout">
      <div>
        <h3>방송별 디자인</h3>
        <div className="scene-list">
          {scenes.map(scene=><button key={scene.image} type="button" aria-pressed={selection===scene.image}
            onClick={()=>choose(scene.image)} style={{backgroundColor:"#"+scene.bg,...finishStyle(scene.image,"#"+scene.accent)}}>
            <span><strong style={{color:"#"+scene.accent,fontFamily:scene.font==="serif" ? "serif" : "inherit"}}>{scene.name}</strong>
              <small>{scene.hint}</small></span>
            {selection===scene.image && <Check size={18}/>}
          </button>)}
        </div>
        <h3>노래책과 맞추기</h3>
        <div className="show-looks">
          <button className="col-span-full" disabled={!kit} aria-pressed={selection === "book"} onClick={() => choose("book")}
            style={kit ? {backgroundColor:kit.bg,color:kit.text,borderColor:kit.accent,...finishStyle(kit.finish,kit.accent)} : undefined}>
            <span>내 노래책 디자인</span>
            {kit && <span style={{color:kit.accent}}>{selection === "book" ? "✓ 선택됨" : "● 미리보기"}</span>}
          </button>
        </div>
        <p>{error ? "노래책 디자인을 읽지 못했어요." : "노래책 색상과 현재 곡·가사 글꼴을 가져와요. 가독성을 위해 색상을 보정하고 배경을 불투명하게 바꿔요."}</p>
        <details className="show-more"><summary>다른 추천 디자인</summary>
        <div className="show-looks">
          {looks.map(look => <button key={look.image} aria-pressed={selection === look.image}
            onClick={() => choose(look.image)} style={{ backgroundImage: `linear-gradient(90deg,#0a0c1bf5,#0a0c1b16),url(/stage/${look.image}.svg)` }}>
            <span>{look.name}</span>{selection === look.image && <Check size={18}/>}
          </button>)}
        </div>
        </details>
        <h3>내 프리셋 · 이 브라우저</h3>
        <div className="show-library">
          <button aria-pressed={selection === "current"} onClick={() => choose("current")}>현재 설정</button>
          {previous && <button aria-pressed={selection === "previous"} onClick={() => choose("previous")}><RotateCcw size={14}/>적용 전 설정</button>}
          {presets.map(p => <button key={p.name} aria-pressed={selection === "my-" + p.name}
            onClick={() => choose("my-" + p.name)}>{p.name}</button>)}
        </div>
        {!compare && selection.startsWith("my-") && <div className="show-delete">
          {remove ? <><button onClick={() => editLibrary(true)}>보관함에서 삭제 확정</button><button onClick={() => setRemove(false)}>취소</button></>
            : <button onClick={() => setRemove(true)}>선택한 프리셋 삭제</button>}
        </div>}
        <form onSubmit={e => { e.preventDefault(); if (name.trim()) editLibrary(false); }}>
          <input aria-label="프리셋 이름" placeholder="예: 금요일 신청곡 방송" value={name} maxLength={PROFILE_NAME_MAX} onChange={e => setName(e.target.value)}/>
          <button disabled={compare || !name.trim()}>보관</button>
        </form>
        <p>선택한 세 화면을 이 노래책 전용으로 보관해요. 브라우저 데이터를 지우면 보관함도 지워져요.</p>
      </div>
      <div className="show-right">
        <div className="show-compare">
          <h3>{compare ? "현재 설정" : choice.name} · 미리보기</h3>
          {changed && <button type="button" aria-pressed={compare} onClick={()=>setCompare(!compare)}>
            {compare ? "선택한 디자인 보기" : "현재 설정과 비교"}
          </button>}
        </div>
        <div className="show-tabs">
          {OVERLAY_KINDS.map(k => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k}>
            {KIND_LABEL[k]}<small>{recommendedSize(compare && base ? base[k] : next[k])}</small>
          </button>)}
        </div>
        {compare && base ? <Monitor config={base[tab]}>{preview(base[tab])}</Monitor> :
          <Monitor config={next[tab]}>{preview(next[tab])}</Monitor>}
        <p>곡명·가사·대기열 패널만 송출돼요. 뒤의 노래방 사진은 예시예요. 신청자 이름 표시 여부와 대기·종료 문구는 기존 설정을 유지해요.</p>
        {base && OVERLAY_KINDS.some(k => recommendedSize(base[k]) !== recommendedSize(next[k])) &&
          <p className="show-size-warning">저장된 크기가 달라요. 적용 후 OBS 소스 크기를 위의 숫자에 맞춰 주세요.</p>}
        <p>연결형 주소 3개에 반영돼요. 독립형 주소와 OBS 소스 크기는 바뀌지 않아요.</p>
        <button className="show-apply" disabled={!changed || compare} onClick={apply}>
          {busy ? "저장 중…" : selection === "previous" ? "세 화면 되돌리기" : "세 화면에 적용"}
        </button>
      </div>
    </fieldset> : !message && <p>저장된 세 화면을 확인하고 있어요…</p>}
    <div role="status">{message}</div>
  </dialog>;
}

export function ShowSets({ disabled, openOnLoad, ...props }: Props & { disabled: boolean; openOnLoad: boolean }) {
  const [open, setOpen] = useState(openOnLoad);
  return <>
    <button type="button" className="show-launch" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Layers size={22}/><span><strong>방송 프리셋</strong>
        <small>{disabled ? "현재 편집을 저장하고 불러오기가 끝나면 열 수 있어요." : "현재 곡 · 가사 · 대기열 디자인을 한 번에 바꿔요."}</small>
      </span><ArrowRight size={18}/>
    </button>
    {open && !disabled && <Library {...props} close={() => setOpen(false)}/>}
  </>;
}
