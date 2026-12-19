import { SUBMIT_ERRORS } from "./songRequest";

const feedback: Record<string, string> = {
  approved: "재생 대기열에 바로 추가했어요.",
  pending: "신청 한 건이 확인 대기에 추가됐어요.",
  ambiguous: "여러 곡이 일치해요. !신청 제목 / 가수로 다시 신청해 주세요.",
  "not-found": "노래책에서 신청한 곡을 찾지 못했어요.",
  stale_message: "접수 시작 이후에 보낸 채팅만 받을 수 있어요. 다시 신청해 주세요.",
  song_changed: "곡 정보가 바뀌었어요. 최신 제목으로 다시 신청해 주세요.",
  server_error: "신청 결과를 확인하지 못했어요. 재생 대기열과 확인 대기를 확인해 주세요.",
  busy: "신청이 몰리고 있어요. 잠시 후 다시 시도해 주세요.",
};

export function chatFeedback(code: string) {
  return (Object.hasOwn(feedback, code) && feedback[code]) || SUBMIT_ERRORS[code]?.message || "처리 결과를 확인해 주세요.";
}
