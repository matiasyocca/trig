const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** SSIDs are arbitrary third-party strings: escape everything that goes into innerHTML. */
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

export const nf = new Intl.NumberFormat();
const fDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fDayYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const fTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const fFull = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const D = (t: number) => new Date(t * 1000);
export const day = (t: number) => fDay.format(D(t));
export const dayYear = (t: number) => fDayYear.format(D(t));
export const time = (t: number) => fTime.format(D(t));
export const dateTime = (t: number) => fFull.format(D(t));
export const sameDay = (a: number, b: number) => D(a).toDateString() === D(b).toDateString();

/** "9:18 PM – 10:12 PM", or with the end day when the span crosses midnight. */
export const timeRange = (a: number, b: number) => `${time(a)} – ${sameDay(a, b) ? '' : day(b) + ' '}${time(b)}`;

export const km = (m: number) => (m / 1000).toFixed(m < 10000 ? 1 : 0);
export const plural = (n: number, one: string, many = one + 's') => `${nf.format(n)} ${n === 1 ? one : many}`;

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** "54 min", "1 h 05 min"; "<1 min" for very short spans. */
export function duration(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 1) return '<1 min';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** Four signal bars for an RSSI in dBm. */
export function signalBars(rssi: number): string {
  const lv = rssi >= -60 ? 4 : rssi >= -70 ? 3 : rssi >= -80 ? 2 : 1;
  return `<span class="bars" aria-hidden="true">${[4, 6, 8, 10].map((h, k) => `<i class="${k < lv ? 'on' : ''}" style="height:${h}px"></i>`).join('')}</span>`;
}
