// When the daily digest is due.

/** Local calendar day ("YYYY-MM-DD") and hour for `now` at `utcOffsetHours`. */
export function localDay(now: number, utcOffsetHours: number): { day: string; hour: number } {
  const local = new Date(now + utcOffsetHours * 3_600_000);
  return { day: local.toISOString().slice(0, 10), hour: local.getUTCHours() };
}

export function digestDue(now: number, digestHour: number, utcOffsetHours: number, lastDay: string | null): boolean {
  const { day, hour } = localDay(now, utcOffsetHours);
  return hour >= digestHour && lastDay !== day;
}
