import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { ScoreboardSkeleton } from './components/Skeleton.jsx';
import { authApi } from './services/endpoints.js';
import { useAuthStore } from './store/authStore.js';

const AuthPage = lazy(() =>
  import('./pages/AuthPage.jsx').then((m) => ({ default: m.AuthPage })),
);
const MatchCentrePage = lazy(() =>
  import('./pages/MatchCentrePage.jsx').then((m) => ({ default: m.MatchCentrePage })),
);
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage.jsx').then((m) => ({ default: m.LeaderboardPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.jsx').then((m) => ({ default: m.ProfilePage })),
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage.jsx').then((m) => ({ default: m.AdminPage })),
);

function RouteFallback() {
  return (
    <div className="py-6">
      <ScoreboardSkeleton />
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="py-16 text-center space-y-3">
      <h1 className="font-editorial text-4xl font-bold text-[#164232]">404</h1>
      <p className="text-sm text-[#5c635e]">That page doesn’t exist.</p>
      <Link
        to="/"
        className="inline-block rounded-lg bg-[#9b1c1c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7f1d1d] transition"
      >
        Back to Home
      </Link>
    </div>
  );
}

export default function App() {
  const { token, setUser, logout, markHydrated } = useAuthStore();

  // Verify persisted session token against real backend on startup
  useEffect(() => {
    if (!token) {
      markHydrated();
      return;
    }
    let active = true;
    authApi
      .me(token)
      .then((res) => {
        if (active && res?.user) setUser(res.user);
      })
      .catch(() => {
        if (active) logout();
      });
    return () => {
      active = false;
    };
  }, [token, setUser, logout, markHydrated]);

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/signup" element={<AuthPage mode="signup" />} />
          <Route path="/match" element={<MatchCentrePage />} />
          <Route path="/match/:id" element={<MatchCentrePage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
