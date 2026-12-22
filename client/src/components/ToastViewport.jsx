import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useToastStore } from '../store/toastStore.js';

const TONES = {
  success: { cls: 'border-[#bfd7c9] bg-[#eef5f1] text-[#123326]', Icon: CheckCircle2, iconCls: 'text-[#164232]' },
  error: { cls: 'border-[#f2c6c6] bg-[#fef2f2] text-[#7f1d1d]', Icon: AlertCircle, iconCls: 'text-[#9b1c1c]' },
  info: { cls: 'border-[#e2cb97] bg-[#fbf5e8] text-[#5c4314]', Icon: Info, iconCls: 'text-[#a67c2e]' },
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
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3 shadow-lg ${cfg.cls}`}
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
