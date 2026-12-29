import { QuickGuidePage } from "./pages/QuickGuidePage";
import { RequestWheelPage } from "./pages/RequestWheelPage";
import { ServiceInfoPage } from "./pages/ServiceInfoPage";
import { SoopPrivacyPage } from "./pages/SoopPrivacyPage";
import { SoopStatusBar } from "./components/SoopStatusBar";
import { PollOverlay } from "./components/LivePoll";
import { useEffect } from "react";
import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useSongs } from "./hooks/useSongs";
import { SongbookSelectPage } from "./pages/SongbookSelectPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { authService } from "./services/authService";
import { RESET_PATH } from "./utils/authRecovery";
import { AdminPage } from "./pages/AdminPage";
import { HomePage } from "./pages/HomePage";
import { SongDetailPage } from "./pages/SongDetailPage";
import { SongFormPage } from "./pages/SongFormPage";
import { SongModePage } from "./pages/SongModePage";
import { ConcertModePage } from "./pages/ConcertModePage";
import { PlaylistsPage } from "./pages/PlaylistsPage";
import { PlaylistDetailPage } from "./pages/PlaylistDetailPage";
import { SettingsPage } from "./pages/SettingsPage";
import { BroadcastDemoPage } from "./pages/BroadcastDemoPage";
import { BroadcastPrepPage } from "./pages/BroadcastPrepPage";
import { BookDesignPage } from "./pages/BookDesignPage";
import { OverlayPage } from "./pages/OverlayPage";
import { QueueOverlayPage } from "./pages/QueueOverlayPage";
import { FeedbackHost } from "./components/ui/feedback";
import { OverlaySettingsPage } from "./pages/OverlaySettingsPage";
import { OverlayStudioPage } from "./pages/OverlayStudioPage";
import { SongRequestPage } from "./pages/SongRequestPage";
import { RequestQueuePage } from "./pages/RequestQueuePage";
import { RequireOwner } from "./components/RequireOwner";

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
      <SoopStatusBar><Routes>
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
      </Routes></SoopStatusBar>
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
