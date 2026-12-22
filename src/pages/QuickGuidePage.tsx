import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronLeft, Search, X } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { categories, findGuides, guideTarget, type Category } from "../utils/quickGuide";
import "./QuickGuidePage.css";

export function QuickGuidePage() {
  const {profile,loading} = useAuth();
  const [params] = useSearchParams();
  const raw = params.get("book") ?? "";
  const book = /^[a-zA-Z0-9_-]{1,80}$/.test(raw) ? raw : undefined;
  const [group,setGroup] = useState<Category|undefined>(()=>categories.find(c=>c===params.get("group")));
  const [query,setQuery] = useState("");
  const [opened,setOpened] = useState("");
  const matches = findGuides(query,group);
  function filter(next?:Category) {
    setGroup(next);
    setOpened("");
  }
  return <main className="quick-guide">
    <Link className="guide-back" to={book ? "/books/"+book : "/"}><ChevronLeft size={17}/>{book ? "노래책으로" : "첫 화면으로"}</Link>
    <header>
      <h1>사용 가이드</h1>
      <p>하고 싶은 일을 고르면 사용 순서와 바로가기가 나와요.</p>
      <label>
        <Search size={20} aria-hidden/>
        <input type="search" aria-label="사용법 검색" placeholder="예) 가사, 투표, OBS, 챕터" value={query}
          onChange={e=>{setQuery(e.target.value);filter();}}/>
        {query && <button aria-label="검색어 지우기" onClick={()=>{setQuery("");filter();}}><X size={18}/></button>}
      </label>
    </header>
    <div role="group" aria-label="가이드 분류" className="guide-filters">
      <button aria-pressed={!group} onClick={()=>filter()}>전체</button>
      {categories.map(c=><button key={c} aria-pressed={group===c} onClick={()=>filter(c)}>{c}</button>)}
    </div>
    <p role="status">{query ? "검색 결과" : group ?? "전체 사용법"} · {matches.length}개</p>
    {!matches.length && <div className="guide-empty">맞는 사용법이 없어요. 다른 단어로 찾아보세요.
      <button onClick={()=>{setQuery("");filter();}}>전체 사용법 보기</button>
    </div>}
    {matches.map(g=>{
      const open = opened===g.id;
      const target = guideTarget(g,profile?.id,book);
      return <section key={g.id}>
        <h2><button aria-expanded={open} aria-controls={"help-"+g.id} onClick={()=>setOpened(open ? "" : g.id)}>
          <small>{g.category}</small><span>{g.title}</span><ChevronDown aria-hidden size={18}/>
        </button></h2>
        <div hidden={!open} id={"help-"+g.id} className="guide-steps">
          <strong>{g.path}</strong>
          <ol>{g.steps.map(step=><li key={step}>{step}</li>)}</ol>
          {g.category!=="시청자" && !loading && !profile && <p>방송자 기능은 로그인 후 내 노래책에서 사용할 수 있어요.</p>}
          {g.category!=="시청자" && profile && book && profile.id!==book && <p>바로가기는 내 노래책을 열어요.</p>}
          {(!loading || g.category==="시청자") && <Link to={target.to}>{target.label}<ArrowRight aria-hidden size={16}/></Link>}
        </div>
      </section>;
    })}
  </main>;
}
