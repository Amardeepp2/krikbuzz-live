import { Wifi, WifiOff, RefreshCw, PauseCircle } from 'lucide-react';

export function LiveBadge({ paused = false }) {
  if (paused) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e2cb97] bg-[#fbf5e8] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#7a5819]">
        <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Stumps / Paused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f2c6c6] bg-[#fef2f2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#9b1c1c]">
      <span className="h-2 w-2 rounded-full bg-[#9b1c1c] live-dot" aria-hidden="true" />
      Live
    </span>
  );
}

export function ConnectionStatus({ status, lastSeq }) {
  const map = {
    connected: {
      icon: Wifi,
      label: 'Synced',
      cls: 'text-[#164232] bg-[#eef5f1] border-[#bfd7c9]',
    },
    syncing: {
      icon: RefreshCw,
      label: 'Syncing',
      cls: 'text-[#44514a] bg-[#f2eee6] border-[#d6cebe]',
      spin: true,
    },
    reconnecting: {
      icon: RefreshCw,
      label: 'Reconnecting',
      cls: 'text-[#7a5819] bg-[#fbf5e8] border-[#e2cb97]',
      spin: true,
    },
    offline: {
      icon: WifiOff,
      label: 'Offline',
      cls: 'text-[#9b1c1c] bg-[#fef2f2] border-[#f2c6c6]',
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
      {lastSeq > 0 && <span className="opacity-70 tabular-nums">· #{lastSeq}</span>}
    </div>
  );
}
