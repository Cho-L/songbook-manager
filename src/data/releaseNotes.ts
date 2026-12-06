interface ReleaseNote {
  version: number;
  title: string;
  changes: readonly { title: string; description: string }[];
}

// Add a note with a higher version at the top when shipping user-facing changes.
export const releaseNotes: readonly [ReleaseNote, ...ReleaseNote[]] = [
  {
    version: 2,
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
