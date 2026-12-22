import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Home, Radio, Trophy, User, Shield, LogOut, LogIn } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';
import { useToastStore } from '../store/toastStore.js';
import { ToastViewport } from '../components/ToastViewport.jsx';

export function AppLayout() {
  const { user, logout } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    pushToast({ tone: 'info', title: 'Signed out', message: 'You can keep watching the match live.' });
    navigate('/');
  }

  const navLinkCls = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
      isActive
        ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
    }`;

  const mobileLinkCls = ({ isActive }) =>
    `flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition ${
      isActive ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#070b16] text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-[#1e2a47] bg-[#070b16]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 font-black text-white text-sm shadow-sm">
              KB
            </span>
            <span className="text-base font-extrabold tracking-tight text-white">
              Krikbuzz <span className="text-blue-400">Live</span>
            </span>
          </Link>

          {/* Desktop nav */}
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
              Leaderboard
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
                Admin
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#1e2a47] bg-[#0e1526] px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-600 transition"
                >
                  <User className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#243255] bg-[#0e1526] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-500 transition"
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
                  className="inline-flex items-center gap-1 rounded-lg border border-[#243255] bg-[#0e1526] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500 transition"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition"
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

      <footer className="hidden md:block border-t border-[#1e2a47] py-4 text-center text-xs text-slate-500">
        Krikbuzz Live — Real-time cricket match centre powered by PostgreSQL, WebSockets, and grounded AI.
      </footer>

      {/* Mobile bottom navigation bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 grid border-t border-[#1e2a47] bg-[#070b16]/95 backdrop-blur-md"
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
