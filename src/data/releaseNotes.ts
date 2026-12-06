interface ReleaseNote {
  version: number;
  title: string;
  changes: readonly { title: string; description: string }[];
}

// Add a note with a higher version at the top when shipping user-facing changes.
export const releaseNotes: readonly [ReleaseNote, ...ReleaseNote[]] = [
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
      {
        title: "업데이트 소식",
        description: "노래책 화면의 ‘업데이트 소식’에서 이번 변경 내용과 이전 소식을 다시 볼 수 있어요.",
      },
    ],
  },
];
