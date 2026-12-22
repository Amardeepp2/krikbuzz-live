import { create } from 'zustand';

const STORAGE_KEY = 'krikbuzz:auth';

function loadInitialAuth() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.user?.id) {
      return { token: parsed.token, user: parsed.user };
    }
    return { token: null, user: null };
  } catch {
    return { token: null, user: null };
  }
}

const initial = typeof window !== 'undefined' ? loadInitialAuth() : { token: null, user: null };

export const useAuthStore = create((set) => ({
  token: initial.token,
  user: initial.user,
  hydrated: false,

  setAuth: ({ token, user }) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
    } catch {
      // Storage unavailable (private mode) — keep session in memory
    }
    set({ token, user, hydrated: true });
  },

  setUser: (user) => {
    set((state) => {
      try {
        if (state.token && user) {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: state.token, user }));
        }
      } catch {
        // ignore
      }
      return { user, hydrated: true };
    });
  },

  markHydrated: () => set({ hydrated: true }),

  logout: () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    set({ token: null, user: null, hydrated: true });
  },
}));
