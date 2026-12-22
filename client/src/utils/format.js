export function getBallChip(ball) {
  if (!ball) return { label: '-', tone: 'neutral' };
  if (ball.wicket) return { label: 'W', tone: 'wicket' };
  if (ball.extraType === 'wide') {
    return { label: ball.extras > 1 ? `${ball.extras}WD` : 'WD', tone: 'extra' };
  }
  if (ball.extraType === 'noball') {
    return { label: ball.batsmanRuns > 0 ? `${ball.batsmanRuns}NB` : 'NB', tone: 'extra' };
  }
  if (ball.extraType === 'bye') return { label: `${ball.extras}B`, tone: 'extra' };
  if (ball.extraType === 'legbye') return { label: `${ball.extras}LB`, tone: 'extra' };
  const runs = ball.batsmanRuns ?? ball.runs ?? ball.totalRuns ?? 0;
  if (runs === 6) return { label: '6', tone: 'six' };
  if (runs === 4) return { label: '4', tone: 'four' };
  if (runs === 0) return { label: '0', tone: 'dot' };
  return { label: String(runs), tone: 'run' };
}

export function formatTime(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export function formatOverLabel(ball) {
  if (!ball) return '';
  return `${ball.over}.${ball.ball}`;
}

export function formatNumber(val, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return num.toFixed(decimals);
}
