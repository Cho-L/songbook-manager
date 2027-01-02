export const categories = ["시청자", "노래책", "방송 준비", "방송 진행", "방송 종료"] as const;
export type Category = typeof categories[number];
export interface Guide {
  id:string;
  category:Category;
  title:string;
  path:string;
  steps:string[];
  button:string;
  route:string;
  keywords?:string;
}

export const guides:Guide[] = [
  {id:"request",category:"시청자",title:"노래를 신청하고 싶어요",path:"노래책 → 신청곡 고르기",
    steps:["시청 중인 방송인의 노래책에서 신청곡 고르기를 눌러요.","신청자 닉네임을 입력하고 곡을 검색한 뒤 신청을 눌러요.","채팅 접수 중에는 !신청밤편지 또는 !신청 아이유 밤편지처럼 보내세요. 같은 제목이 여럿이면 !신청 제목 / 가수로 구분해요."],
    button:"신청 페이지 열기",route:"/request",keywords:"신청곡 시청자 치지직 SOOP 숲"},
  {id:"vote",category:"시청자",title:"다음 곡 투표에 참여하고 싶어요",path:"시청자 신청 페이지 → 진행 중인 투표",
    steps:["노래책 상단에서 다음 곡 투표를 열고 원하는 곡을 한 번 눌러요. 누르는 즉시 투표돼요.","채팅 접수가 켜진 방송은 !투표 2처럼 원하는 곡 번호를 보내도 돼요."],
    button:"투표 확인하기",route:"/request",keywords:"채팅 시청자"},
  {id:"demo",category:"시청자",title:"로그인 없이 방송 화면을 체험하고 싶어요",path:"첫 화면 → 샘플 방송 체험",
    steps:["첫 곡에서 세 줄 자막과 내 화면의 발음 우선을 따로 바꿔 보세요.","채팅 신청 체험을 누르면 샘플 곡이 대기열에 들어가요. 처음부터를 누르면 체험이 초기화돼요.","실제 방송에 신청하려면 방송인이 공유한 신청 주소를 열어 주세요."],
    button:"샘플 방송 체험",route:"/broadcast-demo",keywords:"데모 미리보기"},
  {id:"first-show",category:"방송 준비",title:"첫 방송을 준비하고 싶어요",path:"내 노래책 → 처음 설정하기",
    steps:["도우미를 숨겼다면 더보기에서 처음 설정하기를 다시 열 수 있어요.","곡을 등록한 뒤 한 곡에 MR 주소와 전체 싱크 가사를 준비하세요. 실제 재생과 타이밍은 리허설에서 확인해요.","OBS에서 자막이 보이면 직접 확인 표시를 남기세요. 이 표시는 이 브라우저에만 남고 현재 연결 상태를 뜻하지 않아요.","신청을 받으려면 접수 설정에서 직접 켜 주세요."],
    button:"내 노래책 열기",route:"",keywords:"시작 체크리스트 도우미"},
  {id:"add",category:"노래책",title:"첫 곡을 추가하고 반주를 찾고 싶어요",path:"내 노래책 → 한 곡 추가 또는 노래 추가 → YouTube 반주",
    steps:["제목과 가수를 입력해요. 같은 제목이 여러 곡이면 가수를 확인해요.","YouTube 반주에서 MR 영상을 골라 저장하세요. 반주와 가사는 나중에 추가해도 돼요."],
    button:"노래 추가",route:"/songs/new",keywords:"유튜브 곡 등록"},
  {id:"import",category:"노래책",title:"여러 곡을 한 번에 가져오고 싶어요",path:"내 노래책 → 곡 목록 붙여넣기",
    steps:["메모장이나 엑셀에서 곡 목록을 복사해요. 한 줄에 제목과 가수를 적으면 돼요.","빈 노래책에서는 곡 목록 붙여넣기를 바로 누르세요. 이미 곡이 있으면 곡 관리에서 열어요. 미리보기에서 제목과 가수를 확인한 뒤 추가해요. 이미 있는 곡은 자동으로 빠져요.","JSON이나 CSV는 노래책 하단의 파일 가져오기 또는 곡 관리에서 열어요."],
    button:"내 노래책 열기",route:"",keywords:"엑셀 메모장 노션 복사 붙여넣기 백업 일괄 등록"},
  {id:"lyrics",category:"노래책",title:"노래를 부르면서 가사를 찾고 싶어요",path:"내 노래책 → 곡 옆 부르기(▶) → 가사 찾기·보정",
    steps:["원하는 곡 옆의 재생 버튼을 눌러 노래 부르기 화면을 열어요. 플레이리스트가 없어도 돼요.","가사 찾기·보정에서 제목과 가수를 확인해요. MR과 재생 시간이 비슷하고 싱크가 있는 가사를 먼저 확인하세요."],
    button:"부를 곡 고르기",route:"",keywords:"자동 가사 검색 일본어"},
  {id:"external-clock",category:"방송 진행",title:"다른 앱에서 반주를 틀면서 가사를 넘기고 싶어요",path:"노래 부르기 또는 공연 모드 → 외부 반주 → 가사 시작",
    steps:["MR 영상이 없고 시간 정보가 있는 가사에서만 보여요. 다른 앱에서 반주를 시작할 때 가사 시작을 눌러요.","반주를 멈추면 가사도 일시정지하세요. 가사가 늦으면 +1초, 빠르면 −1초로 맞춰요.","초기화를 누르면 가사 진행이 멈추고 OBS 자막도 지워져요. 외부 앱의 재생과 공연 기록은 직접 관리하세요."],
    button:"부를 곡 고르기",route:"",keywords:"외부 MR 유튜브 타이머 싱크"},
  {id:"design",category:"노래책",title:"노래책 배경과 글꼴을 바꾸고 싶어요",path:"내 노래책 → 더보기 → 노래책 꾸미기",
    steps:["시그니처 무대를 고르거나 배경과 글꼴을 직접 조정해 보세요. 저장하면 신청 화면에도 반영돼요.","방송인 프로필에서 대표곡을 최대 3곡까지 고르고 화살표로 순서를 바꾼 뒤 저장하세요.","홍보 이미지는 노래책의 공유에서 만들어요. OBS는 방송 프리셋 → 내 노래책 디자인에서 미리 보고 세 화면에 적용하세요."],
    button:"노래책 꾸미기",route:"/design",keywords:"시그니처 무대 폰트 테마 코인 노래방 색상 대표곡 순서 홍보 이미지 공유 카드"},
  {id:"ready-picks",category:"방송 준비",title:"오늘 부를 곡을 추천받고 싶어요",path:"방송 준비 → 한 곡으로 리허설 → 오늘 뭐 부르지?",
    steps:["추천 3곡은 후보를 최대 12곡씩 나눠 반주·싱크·자막을 점검해요. 신청 인기순이나 랜덤을 고르면 해당 순서가 유지돼요.","OBS 설정 미확인이나 자막 공백이 보이면 두 화면 리허설로 확인하세요. MR 등록은 영상이 재생된다는 보장이 없어요.","이 곡으로 준비를 누르면 리허설 곡으로 선택돼요. 다른 곡 보기로 후보를 더 볼 수 있어요."],
    button:"방송 준비 열기",route:"/broadcast-prep",keywords:"추천 선곡 오늘 뭐 부르지"},
  {id:"rehearse",category:"방송 준비",title:"송출 전에 가사와 반주를 점검하고 싶어요",path:"내 노래책 → 방송 준비",
    steps:["한 곡은 검색 결과 옆 리허설을 누르면 바로 연습할 수 있어요. 먼저 점검하려면 곡 제목을 누르고 두 화면 리허설에서 내 화면과 시청자 화면을 비교해요. 자막 공백을 누르면 표시할 내용이 없는 줄로 이동해요.","외부 반주를 준비했다면 곡 점검에서 외부 반주 준비함을 체크해요. 이 확인은 현재 화면에만 적용돼요.","공연할 플레이리스트를 선택하고 리허설 시작을 눌러요. 리허설 중에는 앱에서 OBS로 곡 정보를 보내지 않아요."],
    button:"방송 준비 열기",route:"/broadcast-prep",keywords:"연습 방송 전 점검 두 화면 자막 공백 외부 반주"},
  {id:"concert",category:"방송 준비",title:"여러 곡을 순서대로 부르고 싶어요",path:"내 노래책 → 플레이리스트 → 공연 모드로 시작",
    steps:["플레이리스트를 만들거나 기존 목록을 열고 노래를 추가해요.","공연 순서를 정하고 리허설로 MR과 가사를 점검해요. 리허설은 OBS에 송출되지 않아요.","공연 모드로 시작한 뒤 F로 가사에 집중하고 −와 +로 글자 크기를 조절해요. 이전 곡은 P, 다음 동작은 N이에요. 9곡부터 공연 순서에서 제목·가수·초성이나 #12처럼 순번으로 찾아요.","저장한 싱크 가사와 MR을 함께 쓰면 영상 아래에서 가사를 0.5초씩 앞당기거나 늦출 수 있어요."],
    button:"플레이리스트 열기",route:"/playlists",keywords:"연속 재생 세트리스트"},
  {id:"connect",category:"방송 준비",title:"웹과 채팅으로 신청곡을 받고 싶어요",path:"신청곡 대기열 → 접수 설정",
    steps:["시청자 신청곡 받기를 켜고 설정 저장을 눌러요.","시청자 신청 주소를 복사해 방송 공지에 올려요.","채팅도 받으려면 치지직이나 SOOP에서 본인 채널을 연결하고 채팅 접수를 켜세요. SOOP 탭은 새로고침하지 마세요. SOOP 사용 중에는 새 탭에서 치지직을 연결하고 접수를 켜세요."],
    button:"접수 설정 열기",route:"/requests?panel=settings",keywords:"숲 chzzk !신청 신청 링크 공유"},
  {id:"obs",category:"방송 준비",title:"OBS에 현재 곡과 가사를 띄우고 싶어요",path:"더보기 → OBS 스튜디오 → OBS 주소 복사 및 연결",
    steps:["현재 곡, 가사, 신청곡 대기열 중 하나를 골라 디자인을 저장해요.","연결형 주소를 복사해 OBS의 브라우저 소스에 붙여 넣고 권장 크기를 맞춰요. 화면마다 소스를 따로 추가하세요.","방송 키가 든 주소는 시청자에게 공유하지 마세요."],
    button:"오버레이 스튜디오",route:"/overlay-studio?kind=lyrics",keywords:"자막 브라우저 소스"},
  {id:"reading",category:"방송 진행",title:"곡마다 글자 크기와 발음 표시를 기억하고 싶어요",path:"내 노래책 → 노래 부르기 또는 공연 모드 → 가사",
    steps:["내 계정으로 로그인하고 가사 위에서 이 곡만 기억을 켜세요. 켜기 전 변경은 현재 곡에서만 임시로 적용돼요.","발음 우선을 켜면 발음이 위에 크게 보여요. 번역 표시와 글자 크기도 조정해 보세요. 집중 화면의 글자 크기는 별도로 기억해요.","같은 브라우저에서 다시 열면 적용돼요. 이 곡 기억 중을 누르면 이 곡의 화면 설정만 지워져요. OBS 자막과 싱크 보정은 유지돼요.","방송 준비 → 곡별 설정 관리에서 복사와 파일 백업을 할 수 있어요. 복원할 때 기존 설정은 유지돼요."],
    button:"내 노래책 열기",route:"",keywords:"곡별 설정 저장 해제 내 화면"},
  {id:"captions",category:"방송 준비",title:"일본어 가사와 한글 발음을 함께 띄우고 싶어요",path:"오버레이 스튜디오 → 가사 → 자막 구성",
    steps:["곡에 발음과 번역을 먼저 저장해요. 번역은 노래 수정 화면의 가사 번역에서 직접 적거나 자동으로 채울 수 있어요. 공연 화면의 ‘뜻 채우기’는 미리보기 후 ‘번역 적용’을 눌러야 OBS에 반영돼요.","자막 구성에서 원문 + 발음 · 같은 크기 또는 번역 + 발음 + 원문을 골라요.","표시 순서와 크기를 조절하고 긴 가사 테스트로 확인한 뒤 저장해요."],
    button:"가사 스튜디오 열기",route:"/overlay-studio?kind=lyrics",keywords:"OBS 일본어 한국어 발음 자막"},
  {id:"preset",category:"방송 준비",title:"방송 분위기에 맞춰 디자인을 바꾸고 싶어요",path:"더보기 → OBS 스튜디오 → 방송 프리셋",
    steps:["라이브 콘서트, 어쿠스틱 발라드, 시청자 신청곡 중 하나를 골라요.","현재 설정과 비교한 뒤 선택한 디자인 보기로 돌아와요.","세 화면에 적용을 누르면 연결형 OBS 소스가 바뀌어요. 보관만 하면 송출 화면은 그대로예요."],
    button:"방송 프리셋 열기",route:"/overlay-studio?sets=1",keywords:"네온 패널 테마"},
  {id:"poll",category:"방송 진행",title:"시청자 투표로 다음 곡을 정하고 싶어요",path:"신청곡 대기열 → 실시간 투표",
    steps:["재생 대기 중인 곡 2~5개와 시간을 고르고 투표를 시작해요.","시청자에게 신청 페이지나 채팅 명령어 !투표 1을 안내해요. 채팅 투표는 접수 중인 채널에서만 가능해요.","마감 후 1위 곡을 다음 곡으로 예약해요. 동점이면 직접 고르고 재생도 직접 시작해요."],
    button:"실시간 투표 열기",route:"/requests?panel=poll",keywords:"공동 1위"},
  {id:"wheel",category:"방송 진행",title:"룰렛으로 신청곡을 뽑고 싶어요",path:"신청곡 대기열 → 룰렛",
    steps:["재생 대기 목록을 확인하고 룰렛을 돌려요.","당첨곡에서 다음 곡으로 예약을 누르면 대기열 맨 앞으로 이동해요. 현재 곡은 계속 재생돼요."],
    button:"룰렛 열기",route:"/requests?panel=wheel",keywords:"랜덤 추첨"},
  {id:"chapter",category:"방송 진행",title:"다시보기용 챕터를 기록하고 싶어요",path:"신청곡 대기열 → 통계 → 방송 챕터",
    steps:["녹화 시작과 동시에 지금부터 기록을 눌러요. 방송 준비에서는 곡 선택 후 본방 준비 → 기록 시작하고 곡 열기를 눌러요.","같은 브라우저에서 노래 부르기나 공연 모드로 MR을 틀면 첫 재생 시각이 기록돼요.","외부 반주는 가사 시작으로 선곡 기록을 켜거나 챕터 기록 중 → 지금 곡 추가를 눌러요."],
    button:"통계 열기",route:"/requests?panel=stats",keywords:"유튜브 타임스탬프 타임라인 녹화"},
  {id:"report",category:"방송 종료",title:"챕터를 복사하고 방송 결산 카드를 만들고 싶어요",path:"신청곡 대기열 → 통계 → 방송 챕터 → 기록 종료",
    steps:["기록 종료 또는 종료하고 선곡 보관을 누르면 리포트가 열려요. 챕터로 돌아가 시간을 수정하고 목록 복사로 유튜브 설명란에 붙여 넣어요.","직전 보관 방송과 선곡을 비교해 보세요. 추천 기준이 보이면 바꿔 가며 곡을 골라 보세요. 선택한 순서대로 새 플레이리스트를 만들 수 있어요.","방송 결산 카드 만들기에서 디자인을 고르고 PNG로 저장해요. 삭제 전에 보관함에 선곡을 저장해 두세요."],
    button:"통계 열기",route:"/requests?panel=stats",keywords:"이미지 공유 SNS 다운로드 다음 방송 후보 추천곡 플레이리스트"},
  {id:"archive",category:"방송 종료",title:"지난 방송에서 어떤 곡을 불렀는지 찾고 싶어요",path:"신청곡 대기열 → 통계 → 방송 기록 보관함",
    steps:["방송 챕터에서 한 곡 이상 기록한 뒤 종료하고 선곡 보관을 눌러요.","이미 종료했다면 방송 기록 보관함에서 이 방송 저장을 눌러요. 같은 브라우저에 최대 30편까지 남아요. 편집한 챕터는 별도로 복사하세요.","곡명이나 가수로 검색해 방송을 열면 전체 선곡과 결산 카드를 다시 볼 수 있어요."],
    button:"통계 열기",route:"/requests?panel=stats",keywords:"다시 부르기 선곡 추천 보관함 지난 방송"}
];

export function findGuides(q:string, group?:Category) {
  const clean = (s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"");
  const words = q.trim().split(/\s+/).map(clean);
  return guides.filter(g=>{
    if (group && g.category!==group) return false;
    const text = clean([g.category,g.title,g.path,g.keywords,...g.steps].join(" "));
    return words.every(word=>text.includes(word));
  });
}

export function guideTarget(g:Guide, owner?:string, book?:string) {
  if (g.id==="demo") return {to:g.route,label:g.button};
  const viewer = g.category==="시청자";
  const id = viewer ? book : owner;
  if (!id) return viewer ? {to:"/",label:"방송인 노래책 찾기"} : {to:"/admin/login",label:"로그인하고 시작하기"};
  return {to:"/books/"+encodeURIComponent(id)+g.route,label:g.button};
}
