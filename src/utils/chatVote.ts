// Callers normalize incoming chat with NFKC and trim outer whitespace.
export function parseChatVote(command: string): number | null {
  const match = /^!투표[ \t]+([1-5])$/u.exec(command);
  return match ? Number(match[1]) : null;
}
