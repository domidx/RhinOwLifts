// Calendar dates are `YYYY-MM-DD` strings. Arithmetic is done in UTC so daylight saving never shifts a day.
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

const toMs = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y as number, (m as number) - 1, d as number);
};
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, '0');

export function isDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return fromMs(toMs(value)) === value;
}

export const addDays = (date: string, days: number) => fromMs(toMs(date) + days * DAY_MS);
/** Whole days from `b` to `a`: positive when `a` is later. */
export const diffDays = (a: string, b: string) => Math.round((toMs(a) - toMs(b)) / DAY_MS);
export const weekdayIndex = (date: string) => new Date(toMs(date)).getUTCDay();
export const weekdayShort = (date: string) => SHORT[weekdayIndex(date)] as string;
export const weekdayLong = (date: string) => LONG[weekdayIndex(date)] as string;

/** `Tue 5 Jan` */
export function formatDate(date: string): string {
  const d = new Date(toMs(date));
  return `${weekdayShort(date)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
/** `Tue 5 Jan 2027` */
export const formatDateYear = (date: string) => `${formatDate(date)} ${date.slice(0, 4)}`;

/** Today in the user's local time zone. */
export const todayLocal = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
