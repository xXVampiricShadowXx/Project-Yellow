// Pacific time, whatever clock the computer itself is on.
const part = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const bits = t => Object.fromEntries(part.formatToParts(new Date(t * 1000)).map(p => [p.type, +p.value]));
export const behind = t => { const b = bits(t); return Math.round((Date.UTC(b.year, b.month - 1, b.day, b.hour, b.minute, b.second) / 1000 - t) / 60) * 60; }; // seconds to add to get local clock time
export const local = (y, m, d, h = 0, mi = 0, s = 0) => { const u = Date.UTC(y, m - 1, d, h, mi, s) / 1000; let t = u - behind(u); return u - behind(t); };
export const day = t => { const b = bits(t); return { y: b.year, m: b.month, d: b.day, key: `${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`, week: new Date(Date.UTC(b.year, b.month - 1, b.day)).getUTCDay() }; };
/** Timetables count from noon minus 12 hours, and run past 24:00 for trips after midnight. */
export const service = (key, hms) => { const [h, m, s] = hms.split(':').map(Number); return local(+key.slice(0, 4), +key.slice(4, 6), +key.slice(6, 8), 12) - 43200 + h * 3600 + m * 60 + (s || 0); };
