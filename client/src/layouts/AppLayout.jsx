import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Home, Radio, Trophy, User, Shield, LogOut, LogIn } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { useToastStore } from '../store/toastStore.js';
import { ToastViewport } from '../components/ToastViewport.jsx';

function CricketBallCrest() {
  return (
    <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#9b1c1c] border border-[#f5d0d0]/50 shadow-sm shrink-0">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
        <path
          d="M11 4 C14 11, 14 21, 11 28"
          fill="none"
          stroke="#f8f6f1"
          strokeWidth="1.2"
          strokeDasharray="2 2"
          opacity="0.85"
        />
        <path
          d="M21 4 C18 11, 18 21, 21 28"
          fill="none"
          stroke="#f8f6f1"
          strokeWidth="1.2"
          strokeDasharray="2 2"
          opacity="0.85"
        />
      </svg>
    </span>
  );
}

export function AppLayout() {
  const { user, logout } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    pushToast({ tone: 'info', title: 'Signed out', message: 'You can keep following the match live.' });
    navigate('/');
  }

  const navLinkCls = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
      isActive
        ? 'bg-white/15 text-white border border-white/25'
        : 'text-emerald-100/85 hover:bg-white/10 hover:text-white border border-transparent'
    }`;

  const mobileLinkCls = ({ isActive }) =>
    `flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition ${
      isActive ? 'text-[#9b1c1c]' : 'text-[#5c635e] hover:text-[#164232]'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f6f1] text-[#1c1f1d]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#9b1c1c] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Classic Pavilion Green Header with subtle red seam accent bar */}
      <header className="sticky top-0 z-40 bg-[#164232] text-white shadow-sm border-b-2 border-[#9b1c1c]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <CricketBallCrest />
            <div className="leading-none">
              <span className="font-editorial text-lg font-bold tracking-tight text-white">
                Krikbuzz <span className="text-[#e7cfa0]">Live</span>
              </span>
              <span className="hidden sm:block text-[10px] uppercase tracking-[0.18em] text-emerald-100/75 mt-0.5">
                Match Centre
              </span>
            </div>
          </Link>

          {/* Desktop navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkCls}>
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </NavLink>
            <NavLink to="/match/demo" className={navLinkCls}>
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Live Match
            </NavLink>
            <NavLink to="/leaderboard" className={navLinkCls}>
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              Honour Board
            </NavLink>
            {user && (
              <NavLink to="/profile" className={navLinkCls}>
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                Profile
              </NavLink>
            )}
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={navLinkCls}>
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Pavilion Admin
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20 transition"
                >
                  <User className="h-3.5 w-3.5 text-[#e7cfa0]" aria-hidden="true" />
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-transparent px-2.5 py-1.5 text-xs font-medium text-emerald-100 hover:bg-white/10 hover:text-white transition"
                  aria-label="Log out"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Log out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className="rounded-lg bg-[#9b1c1c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7f1d1d] transition shadow-xs"
                >
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 mx-auto w-full max-w-7xl px-4 py-5 pb-24 md:pb-8">
        <Outlet />
      </main>

      <footer className="hidden md:block border-t border-[#e3ddd0] bg-white/70 py-4 text-center text-xs text-[#5c635e]">
        <span className="font-editorial font-semibold text-[#164232]">Krikbuzz Live</span>
        {' · '}Classic Cricket Broadcast · Live PostgreSQL, WebSocket Replay & Grounded Match AI
      </footer>

      {/* Mobile bottom bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 grid border-t border-[#e3ddd0] bg-white/95 backdrop-blur-md shadow-[0_-2px_10px_rgba(22,66,50,0.06)]"
        style={{ gridTemplateColumns: `repeat(${user?.role === 'admin' ? 5 : 4}, minmax(0, 1fr))` }}
        aria-label="Mobile navigation"
      >
        <NavLink to="/" end className={mobileLinkCls}>
          <Home className="h-4 w-4" aria-hidden="true" />
          Home
        </NavLink>
        <NavLink to="/match/demo" className={mobileLinkCls}>
          <Radio className="h-4 w-4" aria-hidden="true" />
          Live
        </NavLink>
        <NavLink to="/leaderboard" className={mobileLinkCls}>
          <Trophy className="h-4 w-4" aria-hidden="true" />
          Ranks
        </NavLink>
        <NavLink to={user ? '/profile' : '/login'} className={mobileLinkCls}>
          <User className="h-4 w-4" aria-hidden="true" />
          {user ? 'Profile' : 'Account'}
        </NavLink>
        {user?.role === 'admin' && (
          <NavLink to="/admin" className={mobileLinkCls}>
            <Shield className="h-4 w-4" aria-hidden="true" />
            Admin
          </NavLink>
        )}
      </nav>

      <ToastViewport />
    </div>
  );
}
