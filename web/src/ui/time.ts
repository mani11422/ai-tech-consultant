const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export function formatAge(isoTimestamp: string, now: number): string {
  const elapsed = now - Date.parse(isoTimestamp);
  if (Number.isNaN(elapsed)) {
    return '-';
  }
  if (elapsed < minute) {
    return 'now';
  }
  if (elapsed < hour) {
    return `${String(Math.floor(elapsed / minute))}m`;
  }
  if (elapsed < day) {
    return `${String(Math.floor(elapsed / hour))}h`;
  }
  return `${String(Math.floor(elapsed / day))}d`;
}

export function formatAgo(isoTimestamp: string, now: number): string {
  const age = formatAge(isoTimestamp, now);
  if (age === 'now') return 'just now';
  if (age === '-') return age;
  return `${age} ago`;
}

export function formatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
