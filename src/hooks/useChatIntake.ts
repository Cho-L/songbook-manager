import { createContext, useContext } from "react";
import { useBookQueue } from "./useBookQueue";
import type { Intake } from "../utils/chatIntake";

// Reuse the SOOP bar's lookup when both platforms serve the same book.
export const IntakeContext = createContext<{ book: string; accepting: Intake } | null>(null);

export function useChatIntake(book?: string): Intake {
  const shared = useContext(IntakeContext);
  const queue = useBookQueue(book && book !== shared?.book ? book : undefined);
  if (shared && shared.book === book) return shared.accepting;
  return queue === null ? null : queue?.accepting;
}
