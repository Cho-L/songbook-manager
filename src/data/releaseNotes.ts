interface ReleaseNote {
  version: number;
  date: string;
  title: string;
  changes: readonly { title: string; description: string }[];
}

// Add a note with a higher version at the top when shipping user-facing changes.
export const releaseNotes: readonly [ReleaseNote, ...ReleaseNote[]] = [
  {
    version: 6,
    date: "2026-12-14",
    title: "공연 전 점검부터 가사 집중까지",
    changes: [
      {
        title: "준비가 필요한 곡만 모아 보기",
        description: "플레이리스트에서 ‘확인 필요’를 누르면 MR이나 가사, 싱크가 빠진 곡과 리허설에서 표시한 곡만 보여요. 실제 공연 순서는 그대로예요.",
      },
      {
        title: "원하는 곡부터 리허설",
        description: "내 플레이리스트에서 ‘여기서 리허설’을 누르면 OBS에 송출하지 않고 연습할 수 있어요. 다시 확인할 곡과 메모는 이 브라우저에 저장돼요.",
      },
      {
        title: "노래하는 동안 가사 크게 보기",
        description: "공연 모드에서 ‘가사 집중’을 누르거나 F 키를 눌러 보세요. 글자 크기를 네 단계로 조절할 수 있고, Esc로 기본 화면에 돌아와요.",
      },
      {
        title: "다음 곡을 한눈에",
        description: "화면 위에서 전체 곡 중 몇 번째인지 확인하세요. PC에서는 아래쪽 재생 버튼 옆에 현재 곡과 다음 곡이 표시돼요.",
      },
    ],
  },
  {
    version: 5,
    date: "2026-12-14",
    title: "노래책 꾸미기부터 공연과 OBS 자막까지",
    changes: [
      {
        title: "노래책 꾸미기는 저장해야 적용돼요",
        description: "등록곡으로 배경과 글꼴을 미리 보고 ‘저장된 모습’과 비교하세요. ‘저장’을 누르면 방문자에게도 반영돼요.",
      },
      {
        title: "노래 부르기와 공연 모드",
        description: "반주를 5초씩 앞뒤로 이동할 수 있어요. 가사를 직접 스크롤한 뒤 ‘현재 줄로’를 누르면 다시 노래를 따라가요.",
      },
      {
        title: "가사와 플레이리스트 검색",
        description: "곡 상세에서 원하는 구절을 찾고 발음과 번역을 따로 켜 보세요. 플레이리스트는 이름으로 검색할 수 있어요.",
      },
      {
        title: "원하는 자막만 골라서 표시",
        description: "‘방송 오버레이 → 가사 스튜디오 열기’에서 원문과 발음을 같은 크기로 띄우거나 번역을 추가하세요. 긴 가사로 배치도 확인할 수 있어요.",
      },
      {
        title: "가사에 한국어 번역 추가",
        description: "곡 추가·수정 화면의 ‘가사 번역’에서 번역을 직접 입력하거나 붙여 넣고 미리 보세요. 싱크가 있는 원문에 맞춰 OBS에 표시돼요.",
      },
    ],
  },
  {
    version: 4,
    date: "2026-12-13",
    title: "내 노래책에 레코드 표지가 생겼어요",
    changes: [
      {
        title: "내 색상으로 꾸미는 표지",
        description: "‘노래책 꾸미기’에서 강조색을 바꾸면 표지의 레코드도 함께 바뀌어요. 기존 배경과 글꼴은 그대로 유지돼요.",
      },
      {
        title: "곡 찾기와 신청",
        description: "검색창을 넓히고 결과 곡 수를 표시했어요. 신청곡과 플레이리스트는 노래책 제목 아래에서 열 수 있어요.",
      },
    ],
  },
  {
    version: 3,
    date: "2026-12-13",
    title: "듣고 싶은 곡을 홈에서 바로 찾아보세요",
    changes: [
      {
        title: "노래책 통합 검색",
        description: "홈에서 제목이나 가수로 곡을 찾아보세요. ‘신청곡 보내기’를 눌러도 검색어가 유지돼요.",
      },
      {
        title: "신청 전 대기열 확인",
        description: "지금 부르는 곡과 다음 순서를 확인하세요. 이미 신청된 곡은 숨길 수 있어요.",
      },
      {
        title: "방송인용 신청곡 관리",
        description: "‘신청곡 관리’에서 현재 곡, 다음 곡, 승인을 기다리는 신청을 한눈에 볼 수 있어요.",
      },
    ],
  },
  {
    version: 2,
    date: "2026-12-06",
    title: "방송 중 신청곡과 공연 복구가 편해졌어요",
    changes: [
      {
        title: "공연 중 신청곡 끼우기",
        description: "공연 화면에서 승인된 신청곡을 예약하고, 부른 뒤 원래 순서의 다음 곡부터 이어갈 수 있어요.",
      },
      {
        title: "중단된 공연 복구",
        description: "신청곡 도중 탭을 닫았다면 같은 브라우저의 방송 준비에서 다음 예정곡을 다시 열 수 있어요.",
      },
      {
        title: "업데이트 소식",
        description: "노래책의 ‘업데이트 소식’에서 최신 변경점과 이전 소식을 다시 볼 수 있어요.",
      },
    ],
  },
  {
    version: 1,
    date: "2026-12-05",
    title: "방송 준비가 더 편해졌어요",
    changes: [
      {
        title: "리허설 메모",
        description: "리허설 중 다시 확인할 곡에 메모를 남기고, 방송 준비에서 모아 볼 수 있어요.",
      },
      {
        title: "가사 오버레이 수신 확인",
        description: "방송 준비에서 OBS에 추가한 가사 브라우저 소스가 최근 응답했는지 볼 수 있어요.",
      },
    ],
  },
];
