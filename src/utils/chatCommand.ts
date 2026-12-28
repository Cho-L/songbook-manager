// The SDK, socket and intake must agree before doing a catalog lookup.
export function requestQuery(input: string): string | null {
  const text = input.normalize("NFKC").trim();
  if (!text.startsWith("!신청")) return null;
  const rest = text.slice(3).replace(/^곡\s+/u, " ");
  // Do not interpret control commands as a partial song title.
  if (/^(?:취소|목록|확인|삭제|방법|현황|순위|마감|시작|곡)(?:[\s\p{P}]|$)/u.test(rest)) return null;
  return rest.trim();
}
