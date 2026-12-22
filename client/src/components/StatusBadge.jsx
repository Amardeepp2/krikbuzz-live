import { Wifi, WifiOff, RefreshCw, PauseCircle } from 'lucide-react';

export function LiveBadge({ paused = false }) {
  if (paused) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-300">
        <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Paused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-emerald-300">
      <span className="h-2 w-2 rounded-full bg-emerald-400 live-dot" aria-hidden="true" />
      Live
    </span>
  );
}

export function ConnectionStatus({ status, lastSeq }) {
  const map = {
    connected: {
      icon: Wifi,
      label: 'Synced',
      cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
    },
    syncing: {
      icon: RefreshCw,
      label: 'Syncing',
      cls: 'text-blue-300 bg-blue-500/10 border-blue-500/30',
      spin: true,
    },
    reconnecting: {
      icon: RefreshCw,
      label: 'Reconnecting',
      cls: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
      spin: true,
    },
    offline: {
      icon: WifiOff,
      label: 'Offline',
      cls: 'text-red-300 bg-red-500/10 border-red-500/30',
    },
  };

  const cfg = map[status] || map.syncing;
  const Icon = cfg.icon;

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${cfg.cls}`}
      role="status"
      aria-live="polite"
    >
      <Icon className={`h-3.5 w-3.5 ${cfg.spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{cfg.label}</span>
      {lastSeq > 0 && <span className="text-slate-400 tabular-nums">· #{lastSeq}</span>}
    </div>
  );
}
