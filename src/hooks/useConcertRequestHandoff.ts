import { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "../components/ui/feedback";
import { getAdminRequestRepository, RequestConflictError } from "../services/songRequestRepository";
import { clearConcertRecovery, recordConcertRecovery } from "../utils/concertRecovery";
import type { BroadcastQueueItem } from "../utils/songRequest";
import type { Song } from "../types/song";

type Insertion = {
  request: BroadcastQueueItem;
  song: Song;
} & (
  { phase: "scheduled" }
  | { phase: "interrupted"; reason: "changed" | "unknown-start" }
  | { phase: "playing"; updatedAt: string; recoveryId: string | null }
);

const QUEUE_CHANNEL = "songbook-request-queue";
const CHECK_PLAYBACK_MS = 5000;
const PLAYBACK_CHECK_TIMEOUT_MS = 4000;

function refreshQueue(bookId: string) {
  try {
    const channel = new BroadcastChannel(QUEUE_CHANNEL);
    channel.postMessage(bookId);
    channel.close();
  } catch {
    // Other screens will update on their next poll.
  }
}

export function useConcertRequestHandoff(
  bookId: string | undefined, playlistId: string | undefined, nextSongId: string | undefined, enabled: boolean
) {
  const [insertion, setInsertion] = useState<Insertion | null>(null);
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!enabled || !bookId || insertion?.phase !== "playing") return;
    const playing = insertion;
    const repo = getAdminRequestRepository();
    let disposed = false;
    let activeCheck: AbortController | null = null;

    async function checkPlayback() {
      if (disposed || locked.current || activeCheck) return;
      const controller = new AbortController();
      activeCheck = controller;
      const timeout = window.setTimeout(() => {
        // Let the next check proceed even if a cancelled request never settles.
        if (activeCheck === controller) activeCheck = null;
        controller.abort();
      }, PLAYBACK_CHECK_TIMEOUT_MS);
      try {
        const current = await repo.get(playing.request.id, controller.signal);
        if (disposed || locked.current || activeCheck !== controller) return;
        if (current && current.bookId === bookId && current.songId === playing.song.id
          && current.status === "playing" && current.updatedAt === playing.updatedAt) return;
        setInsertion((latest) => latest === playing
          ? { phase: "interrupted", reason: "changed", request: playing.request, song: playing.song }
          : latest);
      } catch {
        // A temporary read failure does not tell us who owns playback.
      } finally {
        window.clearTimeout(timeout);
        if (activeCheck === controller) activeCheck = null;
      }
    }

    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(QUEUE_CHANNEL);
      channel.onmessage = (event) => { if (event.data === bookId) void checkPlayback(); };
    } catch {
      // Use the periodic check if BroadcastChannel is unavailable.
    }
    const timer = window.setInterval(checkPlayback, CHECK_PLAYBACK_MS);
    window.addEventListener("focus", checkPlayback);
    void checkPlayback();
    return () => {
      disposed = true;
      activeCheck?.abort();
      activeCheck = null;
      channel?.close();
      window.clearInterval(timer);
      window.removeEventListener("focus", checkPlayback);
    };
  }, [bookId, enabled, insertion]);

  function schedule(request: BroadcastQueueItem, song: Song) {
    if (!enabled || locked.current || insertion?.phase === "playing" || request.status !== "approved"
      || request.songId !== song.id || song.ownerId !== bookId) return;
    setInsertion({ phase: "scheduled", request, song });
  }

  const cancelSchedule = useCallback(() => {
    if (!locked.current) setInsertion((current) => current?.phase === "scheduled" ? null : current);
  }, []);

  const start = useCallback(async () => {
    if (!enabled || !bookId || insertion?.phase !== "scheduled" || locked.current) return;
    locked.current = true;
    setPending(true);
    const repo = getAdminRequestRepository();
    let recovery: ReturnType<typeof recordConcertRecovery> = null;
    let writeAttempted = false;
    try {
      const current = await repo.get(insertion.request.id);
      if (!mounted.current) return;
      if (!current || current.bookId !== bookId || current.songId !== insertion.song.id || current.status !== "approved") {
        setInsertion(null);
        notify("신청곡 상태가 바뀌었어요. 목록에서 다시 선택해 주세요.", "info");
        refreshQueue(bookId);
        return;
      }
      if (playlistId) recovery = recordConcertRecovery(bookId, {
        playlistId, requestId: current.id, songId: insertion.song.id, nextSongId: nextSongId ?? null,
      });
      writeAttempted = true;
      const updatedAt = await repo.setStatus(current.id, "playing", {
        bookId, songId: insertion.song.id, from: "approved", updatedAt: current.updatedAt,
      });
      if (!updatedAt) throw new Error("Missing request state after starting playback");
      if (!mounted.current) {
        await repo.setStatus(current.id, "approved", { bookId, songId: insertion.song.id, from: "playing", updatedAt });
        clearConcertRecovery(bookId, recovery);
        refreshQueue(bookId);
        return;
      }
      setInsertion({ ...insertion, request: { ...insertion.request, requesterName: current.requesterName }, phase: "playing", updatedAt, recoveryId: recovery });
      refreshQueue(bookId);
    } catch (error) {
      if (error instanceof RequestConflictError) {
        clearConcertRecovery(bookId, recovery);
        if (mounted.current) {
          setInsertion(null);
          notify("대기열 상태가 바뀌었거나 다른 신청곡이 재생 중이에요. 목록에서 다시 선택해 주세요.", "info");
        }
      } else if (mounted.current) {
        if (writeAttempted) {
          setInsertion({ ...insertion, phase: "interrupted", reason: "unknown-start" });
        } else {
          notify("신청곡 상태를 불러오지 못했어요. 다시 시도해 주세요.", "error");
        }
      }
      refreshQueue(bookId);
    } finally {
      locked.current = false;
      if (mounted.current) setPending(false);
    }
  }, [bookId, enabled, insertion, nextSongId, playlistId]);

  const finish = useCallback(async (status: "done" | "approved") => {
    if (!enabled || !bookId || insertion?.phase !== "playing" || locked.current) return false;
    locked.current = true;
    setPending(true);
    try {
      await getAdminRequestRepository().setStatus(insertion.request.id, status, {
        bookId, songId: insertion.song.id, from: "playing", updatedAt: insertion.updatedAt,
      });
    } catch (error) {
      if (!(error instanceof RequestConflictError)) {
        if (mounted.current) notify("신청곡 상태를 저장하지 못했어요. 다시 시도해 주세요.", "error");
        return false;
      }
      if (mounted.current) setInsertion({ phase: "interrupted", reason: "changed", request: insertion.request, song: insertion.song });
      refreshQueue(bookId);
      return false;
    } finally {
      locked.current = false;
      if (mounted.current) setPending(false);
    }
    refreshQueue(bookId);
    if (!mounted.current) return false;
    clearConcertRecovery(bookId, insertion.recoveryId);
    setInsertion(null);
    return true;
  }, [bookId, enabled, insertion]);

  return { insertion, pending, schedule, cancelSchedule, start, finish };
}
