import type { SoopState } from "../services/soopSession";

// undefined while loading, null after a failed check.
export type Intake = boolean | null | undefined;

export function chatIntake(overall: Intake, enabled?: boolean) {
  if (overall === undefined) return "접수 확인 중";
  if (overall === null) return "확인 필요";
  if (!overall) return "전체 접수 꺼짐";
  return enabled ? "접수 중" : "채팅 접수 꺼짐";
}

export function soopIntake(overall: Intake, state: SoopState) {
  if (state.offline) return "오프라인";
  if (state.recovering) return "재연결 중";
  if (state.checking) return "연결 확인 중";
  if (state.busy) return state.channelId ? "처리 중" : "연결 중";
  if (!state.channelId) return state.notice ? "재연결 필요" : "미연결";
  return chatIntake(overall, state.enabled);
}
