import { useEffect } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { MatchCentrePage } from './pages/MatchCentrePage.jsx';
import { LeaderboardPage } from './pages/LeaderboardPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { authApi } from './services/endpoints.js';
import { useAuthStore } from './store/authStore.js';

function NotFoundPage() {
  return (
    <div className="py-16 text-center space-y-3">
      <h1 className="text-3xl font-extrabold text-white">404</h1>
      <p className="text-sm text-slate-400">That page doesn’t exist.</p>
      <Link
        to="/"
        className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition"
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
  );
}
