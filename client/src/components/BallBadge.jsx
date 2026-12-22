import { getBallChip } from '../utils/format.js';

const TONE_CLASSES = {
  wicket: 'bg-red-500/20 text-red-300 border-red-500/50',
  six: 'bg-violet-500/25 text-violet-200 border-violet-400/50',
  four: 'bg-blue-500/25 text-blue-200 border-blue-400/50',
  extra: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  run: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30',
  dot: 'bg-slate-800/90 text-slate-300 border-slate-700',
  neutral: 'bg-slate-800 text-slate-400 border-slate-700',
};

export function BallBadge({ ball, size = 'md' }) {
  const { label, tone } = getBallChip(ball);
  const dims =
    size === 'sm'
      ? 'h-7 min-w-7 px-1.5 text-xs'
      : size === 'lg'
        ? 'h-10 min-w-10 px-2.5 text-sm'
        : 'h-8 min-w-8 px-2 text-xs';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-bold tabular-nums shrink-0 ${dims} ${TONE_CLASSES[tone] || TONE_CLASSES.neutral}`}
      aria-label={`Delivery outcome ${label}`}
    >
      {label}
    </span>
  );
}
