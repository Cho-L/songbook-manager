type Selection = {
  emptyBook: boolean;
  loading: boolean;
  error: string | null;
  playlist: boolean;
  selectedId: string | null;
  listsFailed: boolean;
  listsLoaded: boolean;
  listFound: boolean;
  entries: string[] | null | undefined;
  count: number;
};

export function selectionMessage(s: Selection): string | undefined {
  if (s.error) return "노래책을 불러오지 못했어요.";
  if (s.loading) return "노래책을 불러오는 중…";
  if (s.emptyBook) return "아직 등록한 곡이 없어요.";
  if (!s.selectedId) return s.playlist ? "플레이리스트를 선택하세요." : "한 곡부터 준비해 보세요.";
  if (s.playlist) {
    if (s.listsFailed) return "플레이리스트를 불러오지 못했어요.";
    if (!s.listsLoaded) return "플레이리스트 확인 중…";
    if (!s.listFound) return "선택한 플레이리스트를 찾지 못했어요.";
    if (s.entries === undefined) return "곡 순서 확인 중…";
    if (s.entries === null) return "곡 순서를 불러오지 못했어요.";
    if (!s.count) return "재생할 곡이 없는 목록이에요.";
  }
  return s.count ? undefined : "선택한 곡을 찾지 못했어요.";
}

export function inspectionSummary(checks: { issues: string[]; external: boolean }[]) {
  if (!checks.length) return "선택한 곡 없음";
  const review = checks.filter(c => c.issues.length);
  if (checks.length === 1 && review.length) return review[0].issues.join(" · ");
  if (review.length) return checks.length + "곡 중 " + review.length + "곡 확인 필요";
  return checks.some(c => c.external) ? "외부 반주 포함 · 곡 점검 완료" : "반주·가사 점검 완료";
}
