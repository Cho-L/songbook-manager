// undefined while loading, null after a failed check.
export type Intake = boolean | null | undefined;

export function chatIntake(overall: Intake, enabled?: boolean) {
  if (overall === undefined) return "접수 확인 중";
  if (overall === null) return "확인 필요";
  if (!overall) return "전체 접수 꺼짐";
  return enabled ? "접수 중" : "채팅 접수 꺼짐";
}
