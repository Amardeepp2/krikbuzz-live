import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function EmptyState({ title, description, action = null, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#243255] bg-[#0b1120]/60 px-6 py-10 text-center">
      <Icon className="h-8 w-8 text-slate-500 mb-3" aria-hidden="true" />
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-xl border border-red-500/30 bg-red-500/5 px-6 py-8 text-center"
      role="alert"
    >
      <AlertTriangle className="h-7 w-7 text-red-400 mb-2.5" aria-hidden="true" />
      <h3 className="text-sm font-semibold text-red-200">{title}</h3>
      {message && <p className="mt-1 max-w-md text-xs text-red-200/80">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 transition"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}
