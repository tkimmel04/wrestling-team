export const types = {
  practice: 'Practice',
  individual: 'Individual tournament',
  team: 'Team tournament',
  weigh_in: 'Weigh-in',
};
export type Kind = keyof typeof types;
export type TeamEvent = {
  id: string;
  title: string;
  kind: Kind;
  location: string;
  comments: string;
  starts_at: string;
  ends_at: string;
  parent_id: string | null;
};

export function dayKey(d: Date) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
}

export function clock(d: Date) {
  return (d.getHours() % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') +
    (d.getHours() >= 12 ? ' PM' : ' AM');
}

export function atTime(day: Date, value: string) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?$/i.exec(value.trim());
  if (!match) return null;
  let hour = Number(match[1]);
  if (match[3]) {
    if (!hour || hour > 12) return null;
    hour = hour % 12 + (match[3].toLowerCase() === 'pm' ? 12 : 0);
  }
  const result = new Date(day);
  result.setHours(hour, Number(match[2]), 0, 0);
  return result.getHours() === hour ? result : null;
}

export function weighInTimes(parent: TeamEvent) {
  const after = parent.kind === 'practice';
  const anchor = Date.parse(after ? parent.ends_at : parent.starts_at);
  const start = new Date(anchor - (after ? 0 : 30 * 60000));
  return { start, end: new Date(+start + 30 * 60000) };
}

// Each week is a seven-day window starting on the selected local date.
export function weeks(day: Date, count: number, weekdays = [day.getDay()]) {
  if (!Number.isInteger(count) || count < 1 || count > 52) return [];
  const dates: Date[] = [];
  for (let i = 0; i < count * 7; i++) {
    const date = new Date(day.getFullYear(), day.getMonth(), day.getDate() + i, 12);
    if (weekdays.includes(date.getDay())) dates.push(date);
  }
  return dates;
}

export function excludeDates(dates: Date[], skipped: Set<string>) {
  return dates.filter(date => !skipped.has(dayKey(date)));
}
