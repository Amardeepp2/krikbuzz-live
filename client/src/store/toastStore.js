import { create } from 'zustand';

let nextId = 1;

export const useToastStore = create((set) => ({
  toasts: [],

  push: ({ title, message, tone = 'info', durationMs = 4000 }) => {
    const id = nextId++;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, title, message, tone }],
    }));
    if (durationMs > 0) {
      window.setTimeout(() => {
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        }));
      }, durationMs);
    }
    return id;
  },

  dismiss: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
