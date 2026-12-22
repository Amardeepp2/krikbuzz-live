import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useToastStore } from '../store/toastStore.js';

const TONES = {
  success: { cls: 'border-emerald-500/40 bg-[#0d1f1c] text-emerald-100', Icon: CheckCircle2, iconCls: 'text-emerald-400' },
  error: { cls: 'border-red-500/40 bg-[#231015] text-red-100', Icon: AlertCircle, iconCls: 'text-red-400' },
  info: { cls: 'border-blue-500/40 bg-[#0e1a32] text-blue-100', Icon: Info, iconCls: 'text-blue-400' },
};

export function ToastViewport() {
  const { toasts, dismiss } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 md:bottom-5 right-4 left-4 md:left-auto z-50 flex flex-col gap-2 md:w-88 pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const cfg = TONES[toast.tone] || TONES.info;
        const Icon = cfg.Icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3 shadow-xl ${cfg.cls}`}
          >
            <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${cfg.iconCls}`} aria-hidden="true" />
            <div className="min-w-0 flex-1 text-xs">
              {toast.title && <p className="font-semibold">{toast.title}</p>}
              {toast.message && <p className="opacity-85 mt-0.5">{toast.message}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="rounded p-0.5 opacity-70 hover:opacity-100 transition"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
