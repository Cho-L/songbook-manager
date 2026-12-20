import { STAGE_THEMES, type BookDesign } from "../types/bookDesign";
import type { PublicQueue } from "../utils/songRequest";
import { cleanQueueDesign, type QueueDesign } from "../utils/queueDesign";
import { ViewerQueue } from "./ViewerQueue";

const sample: PublicQueue = { accepting:true, pendingCount:1, queue:[
  { status:"playing", title:"별이 뜨는 시간", artist:"하루" },
  { status:"approved", title:"유리 바다", artist:"소라" },
  { status:"approved", title:"우리의 밤", artist:"나래" },
] };

export function QueueDesigner({design,change}: {design:BookDesign; change:(patch:Partial<BookDesign>)=>void}) {
  const q = cleanQueueDesign(design.brand.queue);
  const update = (patch:Partial<QueueDesign>) =>
    change({brand:{...design.brand,queue:cleanQueueDesign({...q,...patch})}});
  const theme = STAGE_THEMES.find(t=>t.look.backdrop === q.theme);
  return <section className="queue-designer">
    <details>
      <summary>신청곡 목록 꾸미기</summary>
      <p className="studio-note">시청자 신청 페이지에 표시될 예시예요. 저장하면 공개 대기열에만 반영돼요.</p>
      <ViewerQueue design={design} queue={sample}/>
      <label>대기열 테마
        <select value={q.theme} onChange={e=>update({theme:cleanQueueDesign({theme:e.target.value}).theme})}>
          <option value="book">노래책과 맞추기</option>
          {STAGE_THEMES.map(t=><option key={t.look.backdrop} value={t.look.backdrop}>{t.label}</option>)}
        </select>
      </label>
      <div className="style-choices" role="group" aria-label="공개 목록 배치">
        {([["list","목록형"],["cards","카드형"],["compact","간결하게"]] as const).map(([key,label])=>
          <button type="button" key={key} onClick={()=>update({layout:key})} aria-pressed={q.layout===key}>{label}</button>)}
      </div>
      <div className="qb-options">
        {([["artist","가수명"],["numbers","대기 순번"],["motion","레코드 회전"],["avatar","프로필 사진"]] as const).map(([key,label])=>
          <label key={key}><input type="checkbox" checked={q[key]} disabled={key==="avatar" ? !design.brand.avatar : key==="motion" && q.avatar && !!design.brand.avatar}
            onChange={e=>update({[key]:e.target.checked})}/> {label}</label>)}
        <label><input type="checkbox" checked={q.size==="large"} onChange={e=>update({size:e.target.checked?"large":"normal"})}/> 큰 글씨</label>
        <label>강조색 <input type="color" value={q.accent ?? theme?.look.accentColor ?? design.accentColor} onChange={e=>update({accent:e.target.value})}/></label>
      </div>
      <p className="studio-note">프로필 사진을 켜면 레코드 대신 표시돼요. 읽기 어려운 강조색은 글자에서 자동 보정해요.</p>
      <div className="style-choices">
        <button type="button" disabled={!q.accent} onClick={()=>update({accent:undefined})}>테마 강조색 복원</button>
        <button type="button" disabled={!design.brand.queue} onClick={()=>change({brand:{...design.brand,queue:undefined}})}>대기열만 초기화</button>
      </div>
    </details>
  </section>;
}
