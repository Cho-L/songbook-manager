import { retryPage } from "./utils/retryPage";
import { ServiceInfoPage } from "./pages/ServiceInfoPage";
import { SoopStatusBar } from "./components/SoopStatusBar";
import { PollOverlay } from "./components/LivePoll";
import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useSongs } from "./hooks/useSongs";
import { SongbookSelectPage } from "./pages/SongbookSelectPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { authService } from "./services/authService";
import { RESET_PATH } from "./utils/authRecovery";
import { OverlayPage } from "./pages/OverlayPage";
import { QueueOverlayPage } from "./pages/QueueOverlayPage";
import { FeedbackHost } from "./components/ui/feedback";
import { RequireOwner } from "./components/RequireOwner";

// Keep the app shell (including the SOOP session) alive when a route chunk fails.
function lazyPage<P extends object>(name: string, load: () => Promise<{ default: ComponentType<P> }>) {
  let recovered: ComponentType<P> | null = null;
  function RetryPage(props: P) {
    const [Page, setPage] = useState(() => recovered);
    const [phase, setPhase] = useState<"idle" | "loading" | "failed">("idle");
    async function retry() {
      setPhase("loading");
      try {
        const page = await retryPage(name);
        recovered = page;
        setPage(() => page);
      } catch {
        setPhase("failed");
      }
    }
    if (Page) return <Page {...props} />;
    return <div role="alert" className="p-8 text-center">
      <p>화면을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>
      <button type="button" disabled={phase === "loading"} className="mt-4 rounded-lg bg-violet-700 px-4 py-3 text-white"
        onClick={() => void retry()}>{phase === "loading" ? "불러오는 중…" : "화면 다시 불러오기"}</button>
      {phase === "failed" && <div className="mt-5 text-sm">
        <p>계속 실패하면 전체 페이지를 새로고침해 주세요. 이 탭의 SOOP 연결은 끊어져요.</p>
        <button type="button" className="mt-2 underline" onClick={() => window.location.reload()}>전체 새로고침</button>
      </div>}
    </div>;
  }
  return lazy(() => load().catch(() => ({ default: RetryPage })));
}

const RequestWheelPage = lazyPage("RequestWheelPage", async () => ({ default: (await import("./pages/RequestWheelPage")).RequestWheelPage }));
const QuickGuidePage = lazyPage("QuickGuidePage", async () => ({ default: (await import("./pages/QuickGuidePage")).QuickGuidePage }));
const SoopPrivacyPage = lazyPage("SoopPrivacyPage", async () => ({ default: (await import("./pages/SoopPrivacyPage")).SoopPrivacyPage }));
const AdminPage = lazyPage("AdminPage", async () => ({ default: (await import("./pages/AdminPage")).AdminPage }));
const HomePage = lazyPage("HomePage", async () => ({ default: (await import("./pages/HomePage")).HomePage }));
const SongDetailPage = lazyPage("SongDetailPage", async () => ({ default: (await import("./pages/SongDetailPage")).SongDetailPage }));
const SongFormPage = lazyPage("SongFormPage", async () => ({ default: (await import("./pages/SongFormPage")).SongFormPage }));
const ConcertModePage = lazyPage("ConcertModePage", async () => ({ default: (await import("./pages/ConcertModePage")).ConcertModePage }));
const SongModePage = lazyPage("SongModePage", async () => ({ default: (await import("./pages/SongModePage")).SongModePage }));
const PlaylistsPage = lazyPage("PlaylistsPage", async () => ({ default: (await import("./pages/PlaylistsPage")).PlaylistsPage }));
const PlaylistDetailPage = lazyPage("PlaylistDetailPage", async () => ({ default: (await import("./pages/PlaylistDetailPage")).PlaylistDetailPage }));
const SettingsPage = lazyPage("SettingsPage", async () => ({ default: (await import("./pages/SettingsPage")).SettingsPage }));
const BroadcastDemoPage = lazyPage("BroadcastDemoPage", async () => ({ default: (await import("./pages/BroadcastDemoPage")).BroadcastDemoPage }));
const BroadcastPrepPage = lazyPage("BroadcastPrepPage", async () => ({ default: (await import("./pages/BroadcastPrepPage")).BroadcastPrepPage }));
const BookDesignPage = lazyPage("BookDesignPage", async () => ({ default: (await import("./pages/BookDesignPage")).BookDesignPage }));
const OverlaySettingsPage = lazyPage("OverlaySettingsPage", async () => ({ default: (await import("./pages/OverlaySettingsPage")).OverlaySettingsPage }));
const OverlayStudioPage = lazyPage("OverlayStudioPage", async () => ({ default: (await import("./pages/OverlayStudioPage")).OverlayStudioPage }));
const SongRequestPage = lazyPage("SongRequestPage", async () => ({ default: (await import("./pages/SongRequestPage")).SongRequestPage }));
const RequestQueuePage = lazyPage("RequestQueuePage", async () => ({ default: (await import("./pages/RequestQueuePage")).RequestQueuePage }));

/**
 * owner 노래책 하위 라우트들은 전부 같은 useSongs(ownerId) 결과를 공유해야
 * 추가/수정/삭제 직후 목록이 즉시 갱신된다. 그래서 이 래퍼가 한 번만
 * useSongs를 호출하고 하위 페이지에 songs/액션을 내려준다.
 */
function ScopedBookRoutes() {
  const { ownerId } = useParams();
  return <BookRoutes key={ownerId} />;
}

function BookRoutes() {
  const { ownerId } = useParams();
  const {
    songs,
    loading,
    error,
    addSong,
    updateSong,
    removeSong,
    removeManySongs,
    removeAllSongs,
    reload,
  } = useSongs(ownerId);

  return (
    <Routes>
      <Route
        path="/"
        element={
          <HomePage
            songs={songs}
            loading={loading}
            error={error}
            addSong={addSong}
            removeManySongs={removeManySongs}
            removeAllSongs={removeAllSongs}
            reload={reload}
          />
        }
      />
      <Route
        path="/songs/new"
        element={
          <RequireOwner>
            <SongFormPage loading={loading} songs={songs} onAdd={addSong} onUpdate={updateSong} />
          </RequireOwner>
        }
      />
      <Route
        path="/songs/:id/edit"
        element={
          <RequireOwner>
            <SongFormPage loading={loading} songs={songs} onAdd={addSong} onUpdate={updateSong} />
          </RequireOwner>
        }
      />
      <Route
        path="/songs/:id"
        element={<SongDetailPage songs={songs} onRemove={removeSong} onUpdate={updateSong} />}
      />
      <Route
        path="/songs/:id/sing"
        element={<SongModePage songs={songs} loading={loading} onUpdate={updateSong} />}
      />
      <Route path="/request" element={<SongRequestPage key={ownerId} songs={songs} loading={loading} error={error} />} />
      <Route
        path="/requests"
        element={
          <RequireOwner ownerOnly>
            <RequestQueuePage key={ownerId} songs={songs} loading={loading} songError={error} reloadSongs={reload} />
          </RequireOwner>
        }
      />
      <Route
        path="/broadcast-prep"
        element={<RequireOwner><BroadcastPrepPage key={ownerId} songs={songs} loading={loading} error={error} /></RequireOwner>}
      />
      <Route path="/playlists" element={<PlaylistsPage />} />
      <Route path="/playlists/:playlistId" element={<PlaylistDetailPage songs={songs} loading={loading} error={error} />} />
      <Route
        path="/playlists/:playlistId/concert"
        element={<ConcertModePage songs={songs} loading={loading} />}
      />
      <Route
        path="/overlay-settings"
        element={
          <RequireOwner>
            <OverlaySettingsPage />
          </RequireOwner>
        }
      />
      <Route
        path="/overlay-studio"
        element={
          <RequireOwner>
            <OverlayStudioPage key={ownerId} />
          </RequireOwner>
        }
      />
      <Route
        path="/design"
        element={
          <RequireOwner>
            <BookDesignPage key={ownerId} songs={songs} />
          </RequireOwner>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/** 일반 앱 화면들 — 어두운 배경 래퍼를 쓴다. 방송 오버레이는 이 래퍼 밖에 있어야 배경이 투명해진다. */
function AppShell() {
  return (
    <div className="min-h-screen bg-[#14161F] text-[#F2F0EA]">
      <SoopStatusBar><Suspense fallback={<p role="status" className="p-8 text-center">화면을 불러오는 중…</p>}><Routes>
        <Route path="/" element={<SongbookSelectPage />} />
        <Route path="/privacy" element={<ServiceInfoPage type="privacy" />} />
        <Route path="/terms" element={<ServiceInfoPage type="terms" />} />
        <Route path="/privacy/soop" element={<SoopPrivacyPage />} />
        <Route path="/guide" element={<QuickGuidePage />} />
        <Route path="/broadcast-demo" element={<BroadcastDemoPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path={RESET_PATH} element={<ResetPasswordPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/books/:ownerId/*" element={<ScopedBookRoutes />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes></Suspense></SoopStatusBar>
      <FeedbackHost />
    </div>
  );
}

function App() {
  const navigate = useNavigate();
  useEffect(() => {
    // Redirect URL 등록이 빠지면 Supabase가 메일 링크를 첫 화면으로 돌려보낸다. 그때도 새 비밀번호 화면으로 이어준다.
    if (authService.recoveryLink === "ready" && window.location.pathname !== RESET_PATH) navigate(RESET_PATH, { replace: true });
  // 페이지를 처음 열 때 한 번만 확인한다. 이후의 이동은 막지 않는다.
  // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  return (
    <Routes>
      <Route path="/books/:ownerId/request-wheel" element={<RequireOwner ownerOnly><Suspense fallback={<p role="status">룰렛 준비 중…</p>}><RequestWheelPage/></Suspense></RequireOwner>}/>
      <Route path="/overlay" element={<OverlayPage />} />
      <Route path="/overlay/queue" element={<QueueOverlayPage />} />
      <Route path="/overlay/poll/:ownerId" element={<PollOverlay />} />
      <Route path="/overlay/song" element={<OverlayPage kind="song" />} />
      <Route path="/overlay/lyrics" element={<OverlayPage kind="lyrics" />} />
      <Route path="*" element={<AppShell />} />
    </Routes>
  );
}

export default App;
