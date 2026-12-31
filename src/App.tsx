import { ServiceInfoPage } from "./pages/ServiceInfoPage";
import { RequestWheelPage } from "./pages/RequestWheelPage";
import { SoopStatusBar } from "./components/SoopStatusBar";
import { PollOverlay } from "./components/LivePoll";
import { lazy, Suspense, useEffect } from "react";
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

function pageUnavailable() {
  return { default: () => <div role="alert" className="p-8 text-center">
    <p>화면을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>
    <button type="button" className="mt-4 underline" onClick={() => window.location.reload()}>새로고침</button>
  </div> };
}

const QuickGuidePage = lazy(() => import("./pages/QuickGuidePage").then(m => ({ default: m.QuickGuidePage }), pageUnavailable));
const SoopPrivacyPage = lazy(() => import("./pages/SoopPrivacyPage").then(m => ({ default: m.SoopPrivacyPage }), pageUnavailable));
const AdminPage = lazy(() => import("./pages/AdminPage").then(m => ({ default: m.AdminPage }), pageUnavailable));
const HomePage = lazy(() => import("./pages/HomePage").then(m => ({ default: m.HomePage }), pageUnavailable));
const SongDetailPage = lazy(() => import("./pages/SongDetailPage").then(m => ({ default: m.SongDetailPage }), pageUnavailable));
const SongFormPage = lazy(() => import("./pages/SongFormPage").then(m => ({ default: m.SongFormPage }), pageUnavailable));
const ConcertModePage = lazy(() => import("./pages/ConcertModePage").then(m => ({ default: m.ConcertModePage }), pageUnavailable));
const SongModePage = lazy(() => import("./pages/SongModePage").then(m => ({ default: m.SongModePage }), pageUnavailable));
const PlaylistsPage = lazy(() => import("./pages/PlaylistsPage").then(m => ({ default: m.PlaylistsPage }), pageUnavailable));
const PlaylistDetailPage = lazy(() => import("./pages/PlaylistDetailPage").then(m => ({ default: m.PlaylistDetailPage }), pageUnavailable));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then(m => ({ default: m.SettingsPage }), pageUnavailable));
const BroadcastDemoPage = lazy(() => import("./pages/BroadcastDemoPage").then(m => ({ default: m.BroadcastDemoPage }), pageUnavailable));
const BroadcastPrepPage = lazy(() => import("./pages/BroadcastPrepPage").then(m => ({ default: m.BroadcastPrepPage }), pageUnavailable));
const BookDesignPage = lazy(() => import("./pages/BookDesignPage").then(m => ({ default: m.BookDesignPage }), pageUnavailable));
const OverlaySettingsPage = lazy(() => import("./pages/OverlaySettingsPage").then(m => ({ default: m.OverlaySettingsPage }), pageUnavailable));
const OverlayStudioPage = lazy(() => import("./pages/OverlayStudioPage").then(m => ({ default: m.OverlayStudioPage }), pageUnavailable));
const SongRequestPage = lazy(() => import("./pages/SongRequestPage").then(m => ({ default: m.SongRequestPage }), pageUnavailable));
const RequestQueuePage = lazy(() => import("./pages/RequestQueuePage").then(m => ({ default: m.RequestQueuePage }), pageUnavailable));

/**
 * owner 노래책 하위 라우트들은 전부 같은 useSongs(ownerId) 결과를 공유해야
 * 추가/수정/삭제 직후 목록이 즉시 갱신된다. 그래서 이 래퍼가 한 번만
 * useSongs를 호출하고 하위 페이지에 songs/액션을 내려준다.
 */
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
        <Route path="/books/:ownerId/*" element={<BookRoutes />} />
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
      <Route path="/books/:ownerId/request-wheel" element={<RequireOwner ownerOnly><RequestWheelPage/></RequireOwner>}/>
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
