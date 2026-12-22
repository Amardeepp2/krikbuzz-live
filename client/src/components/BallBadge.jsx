import { getBallChip } from '../utils/format.js';

const TONE_CLASSES = {
  wicket: 'bg-[#9b1c1c] text-white border-[#7f1d1d] shadow-xs',
  six: 'bg-[#a67c2e] text-white border-[#8b6621] shadow-xs',
  four: 'bg-[#164232] text-white border-[#103226] shadow-xs',
  extra: 'bg-[#fbf5e8] text-[#7a5819] border-[#e2cb97]',
  run: 'bg-[#eef5f1] text-[#164232] border-[#bfd7c9]',
  dot: 'bg-[#f2eee6] text-[#5c635e] border-[#dcd5c6]',
  neutral: 'bg-[#f2eee6] text-[#5c635e] border-[#dcd5c6]',
};

export function BallBadge({ ball, size = 'md' }) {
  const { label, tone } = getBallChip(ball);
  const dims =
    size === 'sm'
      ? 'h-7 min-w-7 px-1.5 text-[11px]'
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
