import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function EmptyState({ title, description, action = null, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#cfc7b6] bg-[#f8f6f1] px-6 py-10 text-center">
      <Icon className="h-8 w-8 text-[#8a8376] mb-3" aria-hidden="true" />
      <h3 className="text-sm font-semibold text-[#1c1f1d]">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs text-[#5c635e]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-xl border border-[#f2c6c6] bg-[#fef2f2] px-6 py-8 text-center"
      role="alert"
    >
      <AlertTriangle className="h-7 w-7 text-[#9b1c1c] mb-2.5" aria-hidden="true" />
      <h3 className="text-sm font-semibold text-[#7f1d1d]">{title}</h3>
      {message && <p className="mt-1 max-w-md text-xs text-[#9b1c1c]/85">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#d6cebe] bg-white px-3.5 py-2 text-xs font-semibold text-[#1c1f1d] hover:bg-[#f2eee6] transition"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}
