// Meal dates are "YYYY-MM-DD" strings in the user's local time zone.
// Weeks start on Monday.

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function fromIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const date = fromIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** The Monday of the week that contains this date. */
export function startOfWeek(iso: string): string {
  const day = fromIsoDate(iso).getDay(); // 0 = Sunday
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** "Mon 21 Dec – Sun 27 Dec" */
export function weekLabel(monday: string): string {
  const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  return `${fmt.format(fromIsoDate(monday))} – ${fmt.format(fromIsoDate(addDays(monday, 6)))}`;
}

export function dayName(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(fromIsoDate(iso));
}

export function dayNumber(iso: string): number {
  return fromIsoDate(iso).getDate();
}
