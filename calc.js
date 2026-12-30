// calc.js: all the date and hour math. Nothing here touches the page.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY = 24 * 60; // minutes in a day

/* ---------- Dates ('2027-02-09') ---------- */
const pad = (n) => String(n).padStart(2, '0');
const toKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const toDate = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
const today = () => toKey(new Date());
const nowTime = () => `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
function addDays(key, count) {
  const date = toDate(key);
  date.setDate(date.getDate() + count);
  return toKey(date);
}
function longDate(key) { // Tuesday, Feb 9
  const d = toDate(key);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}
function shortDate(key) { // Tue, Feb 9
  const d = toDate(key);
  return `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

/* ---------- Times ('17:20') ---------- */
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
function showTime(time) { // 5:20 PM
  const total = toMinutes(time);
  const hour = Math.floor(total / 60);
  return `${hour % 12 || 12}:${pad(total % 60)} ${hour < 12 ? 'AM' : 'PM'}`;
}
function showHours(minutes) { // 8h 20m
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h && m) return `${h}h ${m}m`;
  return m ? `${m}m` : `${h}h`;
}
// Always the same shape, so big numbers don't change width: 8h 05m
const showFullHours = (minutes) => `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;

/* ---------- Shift ---------- */
function getShift(s) {
  const start = toMinutes(s.shiftStart);
  let end = toMinutes(s.shiftEnd);
  if (end <= start) end += DAY; // night shift that ends the next day
  return { start, end, length: end - start, credited: Math.max(0, end - start - s.breakMinutes) };
}

// Turns a day's times into minutes that can be compared, even past midnight.
function getSpan(day, s, outTime) {
  const shift = getShift(s);
  let start = toMinutes(day.in);
  if (start < shift.start - DAY / 2) start += DAY;
  let end = toMinutes(outTime);
  while (end < start) end += DAY;
  return { shift, start, end };
}

const hasWork = (day) => Boolean(day && day.in && day.status !== 'absent' && day.status !== 'off');

// Applies the "count early time in" and "count overtime" settings.
function countedSpan(day, s, outTime) {
  const { shift, start, end } = getSpan(day, s, outTime);
  const from = s.countEarly ? start : Math.max(start, shift.start);
  const to = s.countOvertime ? end : Math.min(end, shift.end);
  return Math.max(0, to - from);
}

// Uses the recorded break. If there is none, takes off the usual break,
// but only when the day was longer than half a shift.
function breakTaken(day, s) {
  if (!hasWork(day) || !day.out) return 0;
  if (day.breakMinutes !== undefined) return day.breakMinutes;
  const { shift, start, end } = getSpan(day, s, day.out);
  return end - start > shift.length / 2 ? s.breakMinutes : 0;
}

// Minutes that count toward the OJT total for a finished day.
function creditedMinutes(day, s) {
  if (!hasWork(day) || !day.out) return 0;
  return Math.max(0, countedSpan(day, s, day.out) - breakTaken(day, s));
}

// Minutes so far today, before timing out.
function minutesSoFar(day, s, now) {
  const onBreak = day.breakStart && day.breakMinutes === undefined;
  return Math.max(0, countedSpan(day, s, onBreak ? day.breakStart : now) - (day.breakMinutes || 0));
}

function minutesBetween(from, to) {
  const diff = toMinutes(to) - toMinutes(from);
  return diff < 0 ? diff + DAY : diff;
}

function lateMinutes(day, s) {
  if (!hasWork(day) || day.status === 'half') return 0;
  const { shift, start } = getSpan(day, s, day.in);
  return Math.max(0, start - shift.start);
}
function overtimeMinutes(day, s) {
  if (!hasWork(day) || !day.out) return 0;
  const { shift, end } = getSpan(day, s, day.out);
  return Math.max(0, end - shift.end);
}

/* ---------- Day status: present, late, half, absent, off or '' ---------- */
function dayStatus(key, data) {
  const day = data.days[key];
  if (day && (day.status === 'absent' || day.status === 'off')) return day.status;
  if (hasWork(day)) {
    if (day.status === 'half') return 'half';
    return lateMinutes(day, data.settings) > 0 ? 'late' : 'present';
  }
  return data.daysOff.some((item) => item.date === key) ? 'off' : '';
}

/* ---------- Totals ---------- */
function totalMinutes(data, until = '9999-12-31') {
  let sum = 0;
  for (const [key, day] of Object.entries(data.days)) {
    if (key <= until) sum += creditedMinutes(day, data.settings);
  }
  return sum;
}

// Hours done, hours left, work days left and the estimated last day.
function getProgress(data, todayKey) {
  const s = data.settings;
  const required = s.requiredHours * 60;
  const done = totalMinutes(data);
  const left = Math.max(0, required - done);
  const perDay = getShift(s).credited;
  const daysLeft = perDay > 0 ? Math.ceil(left / perDay) : null;

  let finish = null;
  if (daysLeft && s.workDays.length) {
    let key = s.startDate > todayKey ? s.startDate : todayKey;
    if (data.days[key] && data.days[key].out) key = addDays(key, 1); // today is already counted
    let remaining = daysLeft;
    for (let i = 0; i < 5000; i++) {
      const status = dayStatus(key, data);
      const isWorkDay = s.workDays.includes(toDate(key).getDay()) || (key === todayKey && hasWork(data.days[key]));
      if (isWorkDay && status !== 'absent' && status !== 'off') remaining--;
      if (remaining === 0) { finish = key; break; }
      key = addDays(key, 1);
    }
  }
  return { required, done, left, perDay, daysLeft, finish };
}
