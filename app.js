// app.js: draws each screen and reacts to taps and typing.

const app = document.getElementById('app');
const $ = (selector) => document.querySelector(selector);

// Makes typed text safe to place inside HTML.
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// What the person is looking at right now (not saved).
const view = { selected: today(), month: today().slice(0, 7), period: 'week', reportDate: today(), slide: 0 };

// Shown where there is no data yet, so boxes keep their size.
const EMPTY = '<span class="empty">--</span>';

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  in: '<path d="M13 4h6v16h-6M4 12h11M11 8l4 4-4 4"/>',
  out: '<path d="M11 4H5v16h6M9 12h11M16 8l4 4-4 4"/>',
  cup: '<path d="M5 9h12v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 3v3M13 3v3"/>'
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/* ---------- Small helpers ---------- */
function save(message) {
  if (!saveData()) return toast('Could not save. Your browser storage may be full or turned off.');
  if (message) toast(message);
}

let toastTimer;
function toast(message) {
  const box = $('#toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 3000);
}

function ask(question, yesLabel) {
  const box = $('#confirm');
  $('#confirm-text').textContent = question;
  $('#confirm-yes').textContent = yesLabel;
  box.returnValue = 'no';
  box.showModal();
  return new Promise((resolve) => box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true }));
}

function applyLook() {
  const s = data.settings;
  const root = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  for (const key of ['accent', 'font', 'size', 'corners']) root.dataset[key] = s[key];
}

const field = (label, name, type, value, extra = '') =>
  `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;

const segments = (label, name, options, current, hideLabel = false) => `
  <fieldset>
    <legend ${hideLabel ? 'hidden' : ''}>${label}</legend>
    <div class="segments" role="radiogroup" aria-label="${label}">
      ${options.map(([value, text]) => `<label><input type="radio" name="${name}" value="${value}" ${value === current ? 'checked' : ''}><span>${text}</span></label>`).join('')}
    </div>
  </fieldset>`;

const toggle = (label, name, help = '') => `
  <label class="switch"><span>${label}${help ? `<small>${help}</small>` : ''}</span>
  <input type="checkbox" role="switch" name="${name}" ${data.settings[name] ? 'checked' : ''}></label>`;

const backTitle = (title, to) => `
  <div class="back"><a class="icon-btn" href="#${to}" aria-label="Back">${icon('back')}</a><h1>${title}</h1></div>`;

const stepper = (label, action) => `
  <div class="stepper">
    <button class="icon-btn" data-action="${action}" data-step="-1" aria-label="Previous">${icon('back')}</button>
    <strong aria-live="polite">${label}</strong>
    <button class="icon-btn" data-action="${action}" data-step="1" aria-label="Next">${icon('next')}</button>
  </div>`;

/* ---------- Home ---------- */
// On a night shift, the record that is still open may belong to yesterday.
function activeDate() {
  const s = data.settings;
  const yesterday = addDays(today(), -1);
  const open = data.days[yesterday];
  const nightShift = toMinutes(s.shiftEnd) <= toMinutes(s.shiftStart);
  if (nightShift && hasWork(open) && !open.out && !hasWork(data.days[today()])) return yesterday;
  return today();
}

function clockStep(day) {
  if (!hasWork(day)) return 'before';
  if (day.out) return 'done';
  if (day.breakStart && day.breakMinutes === undefined) return 'break';
  return 'working';
}

function clockHTML() {
  const s = data.settings;
  const day = data.days[activeDate()];
  const step = clockStep(day);
  const breakUsed = day && day.breakMinutes !== undefined;
  let status, detail;

  if (step === 'before') {
    status = 'Not timed in';
    detail = `Your shift starts at ${showTime(s.shiftStart)}`;
  } else if (step === 'working') {
    status = 'Working';
    detail = `${showHours(minutesSoFar(day, s, nowTime()))} so far, in at ${showTime(day.in)}`;
  } else if (step === 'break') {
    status = 'On break';
    detail = `${minutesBetween(day.breakStart, nowTime())} of ${s.breakMinutes} minutes used`;
  } else {
    status = 'Done for today';
    detail = `${showHours(creditedMinutes(day, s))} credited`;
    if (!breakUsed && breakTaken(day, s)) detail += `, ${breakTaken(day, s)} min break`;
  }

  const tile = (action, name, title, small, look) =>
    `<button class="tile ${look}" data-action="${action}" ${look.startsWith('go') ? '' : 'disabled'}>${icon(name)}<b>${title}</b><small>${small}</small></button>`;

  const inTile = step === 'before'
    ? tile('time-in', 'in', 'Time in', `Due ${showTime(s.shiftStart)}`, 'go-in')
    : tile('time-in', 'in', 'Timed in', showTime(day.in), 'done');

  let breakTile;
  if (step === 'break') {
    const left = s.breakMinutes - minutesBetween(day.breakStart, nowTime());
    breakTile = tile('break-end', 'cup', 'End break', left >= 0 ? `${left} min left` : `${-left} min over`, 'go-break');
  } else if (breakUsed) breakTile = tile('break-start', 'cup', 'Break', `${day.breakMinutes} min`, 'done');
  else if (step === 'working') breakTile = tile('break-start', 'cup', 'Start break', `${s.breakMinutes} min`, 'go-break');
  else breakTile = tile('break-start', 'cup', 'Break', step === 'done' ? 'Not logged' : `${s.breakMinutes} min`, 'wait');

  const outTile = step === 'done'
    ? tile('time-out', 'out', 'Timed out', showTime(day.out), 'done')
    : tile('time-out', 'out', 'Time out', `Due ${showTime(s.shiftEnd)}`, step === 'working' ? 'go-out' : 'wait');

  return `
    <div class="row">
      <div class="one-line"><div class="clock-status">${status}</div><div class="muted one-line">${detail}</div></div>
      <button class="link-btn" data-action="undo" ${step === 'before' ? 'disabled' : ''}>Undo</button>
    </div>
    <div class="clock-buttons">${inTile}${breakTile}${outTile}</div>`;
}

// Redraws only the clock, so the note keeps what is being typed.
function updateClock() {
  const box = $('#clock');
  if (!box) return;
  box.innerHTML = clockHTML();
  box.parentElement.classList.toggle('on-break', clockStep(data.days[activeDate()]) === 'break');
}

function squaresHTML(done, required) {
  const total = 60;
  const filled = Math.min(total, (done / required) * total);
  let html = '';
  for (let block = 0; block < 4; block++) {
    let cells = '';
    for (let i = 0; i < 15; i++) {
      const part = Math.max(0, Math.min(1, filled - (block * 15 + i)));
      cells += `<i style="--fill:${Math.round(part * 100)}%"></i>`;
    }
    html += `<div><div class="block">${cells}</div><small>${Math.round((required / 60 / 4) * (block + 1))}h</small></div>`;
  }
  return `<div class="squares" role="img" aria-label="${showHours(done)} of ${showHours(required)} done">${html}</div>`;
}

function weekHTML() {
  const start = addDays(today(), -((toDate(today()).getDay() + 6) % 7)); // Monday
  let html = '';
  for (let i = 0; i < 7; i++) {
    const key = addDays(start, i);
    const status = dayStatus(key, data);
    if (!status && !data.settings.workDays.includes(toDate(key).getDay())) continue;
    html += `<a class="${status}" href="#edit/${key}"><small>${shortDate(key)}</small><b>${dayLabel(key) || EMPTY}</b></a>`;
  }
  return `<section class="stack wide"><h2>This week</h2><div class="week">${html}</div></section>`;
}

function homeScreen() {
  const s = data.settings;
  const p = getProgress(data, today());
  const date = activeDate();
  const note = (data.days[date] || {}).note || '';
  const forgot = Object.keys(data.days).sort().reverse().find((key) => key < date && hasWork(data.days[key]) && !data.days[key].out);

  return `<div class="home">
    <section class="stack">
      <div><h1>${longDate(today())}</h1>
        ${forgot ? `<a class="notice one-line" href="#edit/${forgot}">No time out on ${shortDate(forgot)}. Fix it</a>`
          : `<p class="muted one-line">Shift ${showTime(s.shiftStart)} to ${showTime(s.shiftEnd)}</p>`}
      </div>
      <div class="hours-left">
        <strong>${showFullHours(p.left)}</strong>
        <div class="row"><b>${p.left ? 'left' : 'left, you finished!'}</b><span class="muted">${showHours(p.done)} of ${showHours(p.required)} done</span></div>
      </div>
      ${s.showProgress ? squaresHTML(p.done, p.required) : ''}
      ${s.showFinish ? `<div class="stats">
        <div><strong>${p.daysLeft === null ? 'Check shift' : `${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'}`}</strong><span class="muted">of work left</span></div>
        <div><strong>${p.finish ? shortDate(p.finish) : p.left ? 'Not set' : 'Done'}</strong><span class="muted">estimated finish</span></div>
      </div>` : ''}
    </section>
    <section class="clock ${clockStep(data.days[date]) === 'break' ? 'on-break' : ''}">
      <div id="clock" class="stack">${clockHTML()}</div>
      ${s.showNote ? `<label class="field">What did you work on today?<textarea id="today-note">${esc(note)}</textarea></label>` : ''}
    </section>
    ${s.showWeek ? weekHTML() : ''}
  </div>`;
}

function clockAction(action) {
  const date = activeDate();
  const day = { ...(data.days[date] || {}) };
  const step = clockStep(day);
  const time = nowTime();

  if (action === 'time-in' && step === 'before') Object.assign(day, { status: day.status === 'half' ? 'half' : 'present', in: time });
  else if (action === 'break-start' && step === 'working') day.breakStart = time;
  else if (action === 'break-end' && step === 'break') day.breakMinutes = minutesBetween(day.breakStart, time);
  else if (action === 'time-out' && step === 'working') day.out = time;
  else if (action === 'undo') { // removes only the last button pressed
    if (day.out) delete day.out;
    else if (day.breakMinutes !== undefined && day.breakStart) delete day.breakMinutes;
    else if (day.breakStart) delete day.breakStart;
    else { delete day.in; delete day.status; delete day.breakMinutes; }
  } else return;

  data.days[date] = day;
  save();
  render(false);
}

/* ---------- Calendar ---------- */
function dayLabel(key) {
  const day = data.days[key];
  const status = dayStatus(key, data);
  if (status === 'absent') return 'Absent';
  if (status === 'off') return 'Off';
  if (!status) return key === today() ? 'Today' : '';
  return day.out ? showHours(creditedMinutes(day, data.settings)) : key === today() ? 'Today' : 'No out';
}

const STATUS_NAMES = { present: 'Present', late: 'Late', half: 'Half day', absent: 'Absent', off: 'Day off' };

function calendarHTML() {
  const [year, month] = view.month.split('-').map(Number);
  const first = toKey(new Date(year, month - 1, 1));
  const start = addDays(first, -toDate(first).getDay());
  let cells = '';
  for (let i = 0; i < 42; i++) { // always 6 weeks, so the calendar never changes height
    const key = addDays(start, i);
    const d = toDate(key).getDate();
    if (!key.startsWith(view.month)) { cells += `<div class="day blank" aria-hidden="true"><b>${d}</b><small></small></div>`; continue; }
    const status = dayStatus(key, data);
    const label = dayLabel(key);
    const rest = data.settings.workDays.includes(toDate(key).getDay()) ? '' : 'rest';
    const classes = ['day', rest, status, key === today() ? 'today' : '', key === view.selected ? 'selected' : ''].join(' ');
    const late = status === 'late' ? '<span class="desktop-only">Late</span>' : '';
    cells += `<button class="${classes}" data-action="pick-day" data-date="${key}" aria-pressed="${key === view.selected}"
      aria-label="${longDate(key)}${status ? `, ${STATUS_NAMES[status]}` : ''}${label ? `, ${label}` : ''}"><b>${d}</b><small>${late}${label.replace(/^(\d+)h (\d+)m$/, (m, h, min) => `${h}:${pad(min)}`)}</small></button>`;
  }
  return `<div class="calendar">
    <div class="cal-head" aria-hidden="true">${WEEKDAYS.map((name) => `<span>${name.slice(0, 3)}</span>`).join('')}</div>
    <div class="cal-days">${cells}</div></div>`;
}

function calendarScreen() {
  const [year, month] = view.month.split('-').map(Number);
  const counts = { present: 0, late: 0, half: 0, absent: 0 };
  let minutes = 0;
  for (const key of Object.keys(data.days).filter((k) => k.startsWith(view.month))) {
    counts[dayStatus(key, data)]++;
    minutes += creditedMinutes(data.days[key], data.settings);
  }
  const day = data.days[view.selected] || {};
  const status = dayStatus(view.selected, data);
  const times = day.in ? `${showTime(day.in)}${day.out ? ` to ${showTime(day.out)}` : ', no time out yet'}` : STATUS_NAMES[status] || '<span class="empty">--:-- to --:--</span>';

  return `<div class="split">
    <div class="stack">
      <div class="row"><h1>Calendar</h1><a class="btn" href="#edit/${view.selected}">${icon('plus')}Add day</a></div>
      ${stepper(`${MONTHS[month - 1]} ${year}`, 'month')}
      ${calendarHTML()}
      <div class="legend">${Object.entries(STATUS_NAMES).map(([key, name]) => `<span><i class="${key}"></i>${name}</span>`).join('')}</div>
      <div><b>${showFullHours(minutes)} this month</b><div class="muted one-line">${counts.present + counts.late + counts.half} present, ${counts.absent} absent, ${counts.late} late</div></div>
      <section class="panel outlined mobile-only">
        <div class="row"><h2>${longDate(view.selected)}</h2><a href="#edit/${view.selected}"><b>${data.days[view.selected] ? 'Edit' : 'Add'}</b></a></div>
        <div class="row"><span>${times}</span><b>${day.out ? showFullHours(creditedMinutes(day, data.settings)) : EMPTY}</b></div>
        <p class="muted one-line">${esc(day.note || '') || 'No notes yet'}</p>
      </section>
    </div>
    <section class="panel outlined desktop-only">${editorHTML(view.selected)}</section>
  </div>`;
}

/* ---------- Add or edit a day ---------- */
function editorHTML(key) {
  const day = data.days[key] || {};
  const status = day.status || (data.daysOff.some((item) => item.date === key) ? 'off' : 'present');
  return `<form id="day-form" class="stack" data-date="${key}" novalidate>
    <h2 class="desktop-only">${longDate(key)}</h2>
    ${field('Date', 'date', 'date', key, 'required')}
    ${segments('Status', 'status', [['present', 'Present'], ['half', 'Half day'], ['absent', 'Absent'], ['off', 'Day off']], status)}
    <fieldset id="work-fields" class="stack">
      <div class="two">${field('Time in', 'in', 'time', day.in || '')}${field('Time out', 'out', 'time', day.out || '')}</div>
      ${field('Unpaid break (minutes)', 'breakMinutes', 'number', day.breakMinutes ?? '', `min="0" max="600" inputmode="numeric" placeholder="Automatic"`)}
      <div class="row credited"><div><b>Credited hours</b><div class="muted" id="credit-help"></div></div><strong id="credit-total"></strong></div>
    </fieldset>
    <label class="field">What you worked on<textarea name="note">${esc(day.note || '')}</textarea></label>
    <p class="error" id="day-error" role="alert"></p>
    <div class="two">
      <button type="button" class="btn btn-danger" data-action="delete-day" ${data.days[key] ? '' : 'disabled'}>Delete day</button>
      <button class="btn btn-main">Save day</button>
    </div>
  </form>`;
}

function readDayForm() {
  const form = $('#day-form');
  const old = data.days[form.dataset.date] || {};
  const day = { status: form.status.value };
  if (form.note.value.trim()) day.note = form.note.value.trim();
  if (day.status === 'present' || day.status === 'half') {
    if (form.in.value) day.in = form.in.value;
    if (form.out.value) day.out = form.out.value;
    if (old.breakStart && form.in.value === old.in) day.breakStart = old.breakStart;
    if (form.breakMinutes.value !== '') day.breakMinutes = Number(form.breakMinutes.value);
  }
  return day;
}

function updateDayForm() {
  const form = $('#day-form');
  if (!form) return;
  const s = data.settings;
  const day = readDayForm();
  $('#work-fields').disabled = day.status === 'absent' || day.status === 'off';
  $('#credit-total').textContent = showFullHours(creditedMinutes(day, s));
  let help = 'Add both times to see the hours.';
  if (day.in && day.out) {
    help = `${breakTaken(day, s)} min break deducted.`;
    const extra = overtimeMinutes(day, s);
    if (extra) help += ` ${showHours(extra)} overtime ${s.countOvertime ? 'included' : 'not counted'}.`;
  }
  $('#credit-help').textContent = help;
}

function saveDay() {
  const form = $('#day-form');
  const key = form.dataset.date;
  const day = readDayForm();
  const works = day.status === 'present' || day.status === 'half';
  let error = '';
  if (works && !day.in) error = 'Add your time in.';
  else if (works && key > today()) error = 'You can only mark a future date as Absent or Day off.';
  else if (works && !day.out && key !== activeDate()) error = 'Add your time out.';
  else if (works && day.in === day.out) error = 'Time in and time out are the same.';
  else if (day.breakMinutes !== undefined && !(day.breakMinutes >= 0)) error = 'Break must be 0 minutes or more.';
  else if (day.out && day.breakMinutes >= minutesBetween(day.in, day.out)) error = 'The break is longer than the time worked.';
  $('#day-error').textContent = error;
  if (error) return;

  data.days[key] = day;
  // Working on a planned day off means it is no longer a day off.
  if (works) data.daysOff = data.daysOff.filter((item) => item.date !== key);
  view.selected = key;
  view.month = key.slice(0, 7);
  save('Day saved');
  if (location.hash === '#calendar') render(false); else location.hash = 'calendar';
}

const editScreen = (key) => `<div class="stack narrow">${backTitle(longDate(key), 'calendar')}${editorHTML(key)}</div>`;

/* ---------- Reports ---------- */
function reportRange() {
  const key = view.reportDate;
  if (view.period === 'day') return { from: key, to: key, label: longDate(key), title: `${longDate(key)}, ${key.slice(0, 4)}` };
  if (view.period === 'week') {
    const from = addDays(key, -((toDate(key).getDay() + 6) % 7)); // Monday
    const to = addDays(from, 6);
    const short = (k) => shortDate(k).split(', ')[1];
    return { from, to, label: `${short(from)} to ${short(to)}`, title: `${short(from)} to ${short(to)}, ${to.slice(0, 4)}` };
  }
  const [year, month] = key.split('-').map(Number);
  const label = `${MONTHS[month - 1]} ${year}`;
  return { from: `${key.slice(0, 7)}-01`, to: `${key.slice(0, 7)}-${pad(new Date(year, month, 0).getDate())}`, label, title: label };
}

function reportRows({ from, to }) {
  const s = data.settings;
  const rows = [];
  for (let key = from; key <= to; key = addDays(key, 1)) {
    const status = dayStatus(key, data);
    if (!status) continue;
    const day = data.days[key] || {};
    const off = data.daysOff.find((item) => item.date === key);
    const minutes = creditedMinutes(day, s);
    rows.push({
      key, status, minutes, day,
      hours: status === 'absent' ? 'Absent' : status === 'off' ? 'Day off' : day.out ? showHours(minutes) : 'No time out',
      note: day.note || (status === 'off' && off ? off.reason : ''),
      late: lateMinutes(day, s),
      overtime: overtimeMinutes(day, s)
    });
  }
  return rows;
}

// The table is the same on the website and on the printed page.
function reportTable(rows, total) {
  const s = data.settings;
  const time = (value) => (value ? showTime(value) : '');
  const columns = 5 + (s.reportLate ? 2 : 0) + (s.reportWork ? 1 : 0);
  const blank = `<tr>${`<td>${EMPTY}</td>`.repeat(columns)}</tr>`;
  return `<table class="${s.reportWork ? 'with-work' : ''}">
    <thead><tr><th>Date</th><th>Time in</th><th>Time out</th><th>Break</th><th>Hours</th>
      ${s.reportLate ? '<th>Late</th><th>Overtime</th>' : ''}${s.reportWork ? '<th>Work done</th>' : ''}</tr></thead>
    <tbody>${rows.map((r) => `<tr><th scope="row">${shortDate(r.key)}</th><td>${time(r.day.in)}</td><td>${time(r.day.out)}</td>
      <td>${r.day.out ? `${breakTaken(r.day, s)}m` : ''}</td><td>${r.hours}</td>
      ${s.reportLate ? `<td>${r.late ? showHours(r.late) : ''}</td><td>${r.overtime ? showHours(r.overtime) : ''}</td>` : ''}
      ${s.reportWork ? `<td>${esc(r.note)}</td>` : ''}</tr>`).join('') || blank.repeat(5)}</tbody>
    <tfoot><tr><th scope="row">Total</th><td></td><td></td><td></td><td>${showHours(total)}</td>${s.reportLate ? '<td></td><td></td>' : ''}${s.reportWork ? '<td></td>' : ''}</tr></tfoot>
  </table>`;
}

const reportFacts = () => {
  const s = data.settings;
  return [['Trainee', s.name], ['School', s.school], ['Program', s.program], ['Company', s.company], ['Shift', `${showTime(s.shiftStart)} to ${showTime(s.shiftEnd)}`]];
};

const reportTotalLine = (range) => (data.settings.reportTotal
  ? `<p class="to-date">Total to date: <b>${showHours(totalMinutes(data, range.to))} of ${data.settings.requiredHours} hours</b></p>` : '');

const reportSignatures = (empty) => (data.settings.reportSignatures
  ? `<div class="signatures"><div><b>${esc(data.settings.name) || empty}</b><br>Trainee signature and date</div>
     <div><b>${esc(data.settings.supervisor) || empty}</b><br>Supervisor signature and date</div></div>` : '');

// What you see on the website: uses the app's own theme.
function previewHTML(range, rows, total) {
  return `<div class="preview" tabindex="0" role="region" aria-label="Report preview"><article>
    <h2>Daily time record</h2><p>${range.title}</p>
    <div class="facts">${reportFacts().map(([name, value]) => `<div><span>${name}</span><b>${esc(value) || EMPTY}</b></div>`).join('')}</div>
    ${reportTable(rows, total)}${reportTotalLine(range)}${reportSignatures(EMPTY)}
  </article></div>`;
}

/* ---------- Printing ---------- */
const PAPERS = { // width and height in millimeters
  a4: { name: 'A4', width: 210, height: 297, size: '8.27 x 11.69 in' },
  letter: { name: 'Letter', width: 215.9, height: 279.4, size: '8.5 x 11 in' },
  legal: { name: 'Legal', width: 215.9, height: 355.6, size: '8.5 x 14 in' },
  long: { name: 'Long', width: 215.9, height: 330.2, size: '8.5 x 13 in' }
};
const MARGIN = 12; // millimeters on every side
// Text size (pt) and row spacing (em), from roomy to tight.
const FITS = [[11, 0.5], [10.5, 0.45], [10, 0.4], [9.5, 0.35], [9, 0.28], [8.5, 0.2]];

// Builds the printed page and picks the largest text that fits on one page.
// A report too long for one page uses 9.5pt and continues on the next page.
function preparePrint() {
  const range = reportRange();
  const rows = reportRows(range);
  const total = rows.reduce((sum, r) => sum + r.minutes, 0);
  const paper = PAPERS[data.settings.reportPaper] || PAPERS.a4;
  const width = paper.width - MARGIN * 2;
  const height = ((paper.height - MARGIN * 2 - 3) * 96) / 25.4; // in pixels, with 3mm to spare

  $('#print-page').innerHTML = `<article class="sheet" style="width:${width}mm">
    <header><h1>Daily time record</h1><p>${range.title}</p></header>
    <div class="facts">${reportFacts().filter(([, value]) => value).map(([name, value]) => `<div>${name}: <b>${esc(value)}</b></div>`).join('')}</div>
    ${reportTable(rows, total)}${reportTotalLine(range)}${reportSignatures('&nbsp;')}
  </article>`;
  $('#print-size').textContent = `@page { size: ${paper.width}mm ${paper.height}mm; margin: ${MARGIN}mm; }`;

  const sheet = $('.sheet');
  const use = ([text, space]) => { sheet.style.fontSize = `${text}pt`; sheet.style.setProperty('--space', `${space}em`); };
  const fit = FITS.find((option) => { use(option); return sheet.offsetHeight <= height; });
  if (!fit) use(FITS[3]);
  return { paper, onePage: Boolean(fit) };
}

// Runs for the Print button and for Ctrl + P.
addEventListener('beforeprint', () => { if (location.hash === '#reports') preparePrint(); });

function reportsScreen() {
  const range = reportRange();
  const rows = reportRows(range);
  const total = rows.reduce((sum, r) => sum + r.minutes, 0);
  const absent = rows.filter((r) => r.status === 'absent').length;
  const present = rows.filter((r) => ['present', 'late', 'half'].includes(r.status)).length;

  return `<div class="split report">
    <div class="stack">
      <h1>Reports</h1>
      ${segments('Report period', 'period', [['day', 'Day'], ['week', 'Week'], ['month', 'Month']], view.period, true)}
      ${stepper(range.label, 'report')}
      <section class="panel mobile-only">
        <div class="row"><span class="big-total">${showFullHours(total)}</span><span class="muted">${present} present, ${absent} absent</span></div>
        <div class="report-list" tabindex="0" role="region" aria-label="Days in this report">${rows.map((r) => `<div><div class="one-line"><b>${shortDate(r.key)}</b><div class="muted one-line">${esc(r.note) || 'No notes'}</div></div><b>${r.hours}</b></div>`).join('')}${
          `<div aria-hidden="true"><div><b>${EMPTY}</b><div class="muted">${rows.length ? '&nbsp;' : 'No record yet'}</div></div><b>${EMPTY}</b></div>`.repeat(Math.max(0, 5 - rows.length))}</div>
      </section>
      <button class="btn btn-main" data-action="print" ${rows.length ? '' : 'disabled'}>Print or save as PDF</button>
      <div>${segments('Paper size', 'reportPaper', Object.entries(PAPERS).map(([key, paper]) => [key, paper.name]), data.settings.reportPaper)}
        <p class="muted one-line" id="paper-help"></p></div>
      <section><h2>Include in the report</h2>
        ${toggle('Work done each day', 'reportWork')}${toggle('Total hours to date', 'reportTotal')}
        ${toggle('Signature lines', 'reportSignatures')}${toggle('Late and overtime columns', 'reportLate')}
      </section>
      <a class="nav-row" href="#details"><span>Report details<small>Your name, school, supervisor</small></span>${icon('next')}</a>
    </div>
    ${previewHTML(range, rows, total)}
  </div>`;
}

/* ---------- Settings ---------- */
function settingsScreen() {
  const s = data.settings;
  const options = (...names) => names.map((name) => [name.toLowerCase(), name]);
  const upcoming = data.daysOff.filter((item) => item.date >= today()).length;
  return `<div class="stack"><h1>Settings</h1><div class="split even">
    <section class="panel stack"><h2>Appearance</h2>
      ${segments('Theme', 'theme', options('System', 'Light', 'Dark'), s.theme)}
      <fieldset><legend>Accent color</legend><div class="swatches">
        ${['pine', 'blue', 'plum', 'rose', 'rust', 'ink'].map((name) => `<label data-theme="${document.documentElement.dataset.theme}" data-accent="${name}"><input type="radio" name="accent" value="${name}" aria-label="${name}" ${s.accent === name ? 'checked' : ''}><span>${icon('check')}</span></label>`).join('')}
      </div></fieldset>
      ${segments('Font', 'font', options('Clean', 'Rounded', 'Classic'), s.font)}
      ${segments('Text size', 'size', options('Small', 'Medium', 'Large'), s.size)}
      ${segments('Corners', 'corners', options('Square', 'Soft', 'Round'), s.corners)}
    </section>
    <div class="stack">
      <section class="panel"><h2>Show on Home</h2>
        ${toggle('Progress squares', 'showProgress')}${toggle('Estimated finish', 'showFinish')}${toggle('Task note', 'showNote')}${toggle('This week', 'showWeek')}
      </section>
      <section class="panel"><h2>OJT</h2>
        <a class="nav-row" href="#setup"><span>Hours and shift<small>${s.requiredHours} hours, ${showTime(s.shiftStart)} to ${showTime(s.shiftEnd)}</small></span>${icon('next')}</a>
        <a class="nav-row" href="#daysoff"><span>Days off<small>${upcoming} coming up</small></span>${icon('next')}</a>
        <a class="nav-row" href="#details"><span>Report details<small>Your name, school, supervisor</small></span>${icon('next')}</a>
        ${toggle('Count early time in', 'countEarly', `When off, hours start at ${showTime(s.shiftStart)} even if you time in earlier`)}
        ${toggle('Count overtime', 'countOvertime', `When on, time past ${showTime(s.shiftEnd)} is added`)}
      </section>
      <section class="panel"><h2>Help</h2>
        <a class="nav-row" href="#tutorial"><span>How to use this app<small>A quick 3-slide guide</small></span>${icon('next')}</a>
      </section>
      <section class="panel stack"><h2>Backup</h2>
        <p class="muted two-lines">Your records are saved only in this browser. ${s.lastBackup ? `Last backup: ${shortDate(s.lastBackup)}.` : 'You have no backup yet.'}</p>
        <div class="two"><button class="btn btn-main" data-action="backup">Back up</button><button class="btn" data-action="restore">Restore</button></div>
      </section>
    </div>
  </div></div>`;
}

function setupScreen() {
  const s = data.settings;
  const first = !data.setupDone;
  return `<form id="setup-form" class="stack narrow" novalidate>
    ${first ? '<div><h1>Set up your OJT</h1><p class="muted">You can change these later in Settings.</p></div>' : backTitle('Hours and shift', 'settings')}
    <div class="two">${field('Required hours', 'requiredHours', 'number', s.requiredHours, 'min="1" max="5000" inputmode="numeric"')}${field('Start date', 'startDate', 'date', s.startDate || today())}</div>
    ${field('Company', 'company', 'text', s.company, 'maxlength="100"')}
    <div class="two">${field('Shift starts', 'shiftStart', 'time', s.shiftStart)}${field('Shift ends', 'shiftEnd', 'time', s.shiftEnd)}</div>
    ${field('Unpaid break (minutes)', 'breakMinutes', 'number', s.breakMinutes, 'min="0" max="600" inputmode="numeric"')}
    <fieldset><legend>Work days</legend><div class="weekdays">
      ${WEEKDAYS.map((name, i) => `<label><input type="checkbox" name="workDays" value="${i}" aria-label="${name}" ${s.workDays.includes(i) ? 'checked' : ''}><span>${name.slice(0, 3)}</span></label>`).join('')}
    </div></fieldset>
    <div class="credited"><strong id="setup-days"></strong><div class="muted" id="setup-help"></div></div>
    <p class="error" id="setup-error" role="alert"></p>
    <button class="btn btn-main">${first ? 'Start tracking' : 'Save changes'}</button>
    ${first ? '<button type="button" class="btn" data-action="restore">Restore from a backup</button>' : ''}
  </form>`;
}

function readSetupForm() {
  const form = $('#setup-form');
  return {
    requiredHours: Number(form.requiredHours.value),
    startDate: form.startDate.value,
    company: form.company.value.trim(),
    shiftStart: form.shiftStart.value,
    shiftEnd: form.shiftEnd.value,
    breakMinutes: Number(form.breakMinutes.value),
    workDays: [...form.querySelectorAll('[name="workDays"]:checked')].map((box) => Number(box.value))
  };
}

function setupError(v) {
  if (!(v.requiredHours > 0)) return 'Enter the total hours your program requires.';
  if (!v.startDate) return 'Choose your start date.';
  if (!v.shiftStart || !v.shiftEnd) return 'Enter when your shift starts and ends.';
  if (v.shiftStart === v.shiftEnd) return 'Your shift starts and ends at the same time.';
  if (!(v.breakMinutes >= 0) || getShift(v).credited === 0) return 'The break must be shorter than your shift.';
  if (!v.workDays.length) return 'Choose at least one work day.';
  return '';
}

function updateSetupForm() {
  if (!$('#setup-form')) return;
  const v = readSetupForm();
  const ok = !setupError(v);
  const perDay = ok ? getShift(v).credited : 0;
  $('#setup-days').textContent = ok ? `${Math.ceil((v.requiredHours * 60) / perDay)} work days in total` : 'Fill in the details above';
  $('#setup-help').textContent = ok ? `${showHours(perDay)} credited a day, after the break` : 'Your total will show here';
}

function saveSetup() {
  const values = readSetupForm();
  const error = setupError(values);
  $('#setup-error').textContent = error;
  if (error) return;
  const first = !data.setupDone;
  Object.assign(data.settings, values);
  data.setupDone = true;
  save(first ? '' : 'Changes saved');
  location.hash = first ? 'home' : 'settings';
}

function detailsScreen() {
  const s = data.settings;
  return `<form id="details-form" class="stack narrow">
    ${backTitle('Report details', 'settings')}
    <p class="muted">These appear at the top of your report and on the signature lines.</p>
    ${[['Your name', 'name'], ['School', 'school'], ['Program', 'program'], ['Company', 'company'], ['Supervisor', 'supervisor']].map(([label, name]) => field(label, name, 'text', s[name], 'maxlength="100"')).join('')}
    <button class="btn btn-main">Save details</button>
  </form>`;
}

function daysOffScreen() {
  const finish = getProgress(data, today()).finish;
  const items = [...data.daysOff].sort((a, b) => a.date.localeCompare(b.date));
  return `<div class="stack narrow">
    ${backTitle('Days off', 'settings')}
    <div><h2>${finish ? `You finish on ${shortDate(finish)}` : 'No finish date yet'}</h2><p class="muted">Days off are skipped when working out your finish date.</p></div>
    <section class="panel off-list" tabindex="0" role="region" aria-label="Your days off">${items.map((item) => `<div class="list-row"><div class="one-line"><b>${esc(item.reason)}</b><div class="muted one-line">${shortDate(item.date)}, ${item.type === 'absence' ? 'planned absence' : 'holiday'}</div></div>
      <button class="link-btn link-danger" data-action="remove-off" data-date="${item.date}" aria-label="Remove ${esc(item.reason)}">Remove</button></div>`).join('')}${
      `<div class="list-row"><div><b>${EMPTY}</b><div class="muted">${items.length ? '&nbsp;' : 'Holiday or planned absence'}</div></div></div>`.repeat(Math.max(0, 4 - items.length))}</section>
    <form id="off-form" class="panel stack" novalidate><h2>Add a day off</h2>
      <div class="two">${field('Date', 'date', 'date', '')}${field('Reason', 'reason', 'text', '', 'maxlength="60"')}</div>
      ${segments('Type', 'type', [['holiday', 'Holiday'], ['absence', 'Planned absence']], 'holiday')}
      <p class="error" id="off-error" role="alert"></p>
      <button class="btn btn-main">Add day off</button>
    </form>
  </div>`;
}

/* ---------- Tutorial ---------- */
const SLIDES = [
  {
    title: 'Tap when you arrive, rest and leave',
    text: 'Use the three buttons on Home. Your hours are added up for you. If you tap by mistake, press Undo.',
    picture: () => `<div class="clock-buttons">
      <div class="tile go-in">${icon('in')}<b>Time in</b><small>8:00 AM</small></div>
      <div class="tile go-break">${icon('cup')}<b>Break</b><small>60 min</small></div>
      <div class="tile go-out">${icon('out')}<b>Time out</b><small>5:00 PM</small></div></div>`
  },
  {
    title: 'See how much is left',
    text: 'The squares fill up as you log hours, with your estimated finish date below. Forgot a day? Add or fix it in Calendar.',
    picture: () => squaresHTML(180 * 60, 480 * 60)
  },
  {
    title: 'Print your report, keep a backup',
    text: 'Reports makes a daily time record by day, week or month. Your records stay only in this browser, so back up weekly in Settings.',
    picture: () => `<div class="mini-paper"><b>Daily time record</b>
      ${[['Mon', '8:00 AM', '5:00 PM', '8h'], ['Tue', '8:00 AM', '5:00 PM', '8h'], ['Wed', '8:00 AM', '12:00 PM', '4h']].map((r) => `<div>${r.map((x) => `<span>${x}</span>`).join('')}</div>`).join('')}</div>`
  }
];

function tutorialScreen() {
  const slide = SLIDES[view.slide];
  const last = view.slide === SLIDES.length - 1;
  return `<section class="tutorial narrow stack" aria-label="How to use this app">
    <div class="row"><span class="muted">${view.slide + 1} of ${SLIDES.length}</span><button class="link-btn" data-action="tutorial-done">Skip</button></div>
    <div class="picture" aria-hidden="true">${slide.picture()}</div>
    <div class="words"><h1 id="slide-title" tabindex="-1">${slide.title}</h1><p>${slide.text}</p></div>
    <div class="dots" aria-hidden="true">${SLIDES.map((x, i) => `<i class="${i === view.slide ? 'on' : ''}"></i>`).join('')}</div>
    <div class="two">
      <button class="btn" data-action="slide" data-step="-1" ${view.slide ? '' : 'disabled'}>Back</button>
      ${last ? `<button class="btn btn-main" data-action="tutorial-done">${data.setupDone ? 'Done' : 'Set up my OJT'}</button>`
        : '<button class="btn btn-main" data-action="slide" data-step="1">Next</button>'}
    </div>
  </section>`;
}

/* ---------- Showing the right screen ---------- */
const SCREENS = {
  home: homeScreen, calendar: calendarScreen, reports: reportsScreen, settings: settingsScreen,
  setup: setupScreen, details: detailsScreen, daysoff: daysOffScreen, tutorial: tutorialScreen
};
const MENU_FOR = { edit: 'calendar', details: 'settings', daysoff: 'settings', setup: 'settings', tutorial: 'settings' };

function render(moveToTop = true) {
  let [name, param] = location.hash.slice(1).split('/');
  if (!data.setupDone) name = data.tutorialDone ? 'setup' : 'tutorial'; // first visit
  if (name === 'edit') {
    app.innerHTML = editScreen(isDate(param) ? param : today());
  } else {
    if (!SCREENS[name]) name = 'home';
    app.innerHTML = SCREENS[name]();
  }
  document.body.classList.toggle('setup-mode', !data.setupDone);
  document.querySelectorAll('.menu a').forEach((link) => {
    if (link.hash === `#${MENU_FOR[name] || name}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  updateDayForm();
  updateSetupForm();
  const reports = name === 'reports';
  document.body.classList.toggle('print-report', reports);
  if (reports) {
    const { paper, onePage } = preparePrint();
    $('#paper-help').textContent = `${paper.size}, ${onePage ? 'fits on 1 page' : 'more than 1 page'}`;
  }
  if (moveToTop) { scrollTo(0, 0); app.focus({ preventScroll: true }); }
}

/* ---------- Taps ---------- */
function moveMonth(key, step) {
  const [year, month] = key.split('-').map(Number);
  return toKey(new Date(year, month - 1 + step, 1));
}

const ACTIONS = {
  month(button) { view.month = moveMonth(view.month, Number(button.dataset.step)).slice(0, 7); render(false); },
  report(button) {
    const step = Number(button.dataset.step);
    if (view.period === 'month') view.reportDate = moveMonth(view.reportDate, step);
    else view.reportDate = addDays(view.reportDate, view.period === 'week' ? step * 7 : step);
    render(false);
  },
  'pick-day'(button) { view.selected = button.dataset.date; render(false); $(`[data-date="${view.selected}"]`)?.focus({ preventScroll: true }); },
  async 'delete-day'() {
    const key = $('#day-form').dataset.date;
    if (!(await ask(`Delete the record for ${longDate(key)}? This can't be undone.`, 'Delete'))) return;
    delete data.days[key];
    save('Day deleted');
    if (location.hash === '#calendar') render(false); else location.hash = 'calendar';
  },
  'remove-off'(button) {
    data.daysOff = data.daysOff.filter((item) => item.date !== button.dataset.date);
    save('Day off removed');
    render(false);
  },
  slide(button) {
    view.slide = Math.max(0, Math.min(SLIDES.length - 1, view.slide + Number(button.dataset.step)));
    render(false);
    $('#slide-title').focus({ preventScroll: true });
  },
  'tutorial-done'() {
    view.slide = 0;
    data.tutorialDone = true;
    save();
    if (data.setupDone) location.hash = 'settings'; else render();
  },
  print() { window.print(); },
  backup() {
    data.settings.lastBackup = today();
    save('Backup downloaded');
    downloadBackup(`ojt-backup-${today()}.json`);
    render(false);
  },
  restore() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      try {
        const backup = await readBackup(input.files[0]);
        if (data.setupDone && !(await ask('Replace everything in this browser with the backup?', 'Replace'))) return;
        data = backup;
        save('Backup restored');
        applyLook();
        render();
      } catch {
        toast('That file is not an OJT Tracker backup.');
      }
    };
    input.click();
  }
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (ACTIONS[action]) ACTIONS[action](button);
  else clockAction(action);
});

/* ---------- Typing and choosing ---------- */
document.addEventListener('input', (event) => {
  if (event.target.id === 'today-note') {
    const date = activeDate();
    data.days[date] = { ...(data.days[date] || {}), note: event.target.value };
    save();
  }
  if (event.target.closest('#day-form')) updateDayForm();
  if (event.target.closest('#setup-form')) updateSetupForm();
});

document.addEventListener('change', (event) => {
  const { name, value, type, checked } = event.target;
  if (event.target.closest('#day-form')) {
    if (name === 'date' && isDate(value)) { // open the record for the new date
      view.selected = value;
      view.month = value.slice(0, 7);
      if (location.hash === '#calendar') render(false); else location.replace(`#edit/${value}`);
    }
    return;
  }
  if (event.target.closest('form')) return;
  if (name === 'period') { view.period = value; render(false); $('[name="period"]:checked').focus(); return; }
  if (!(name in data.settings)) return;
  data.settings[name] = type === 'checkbox' ? checked : value; // settings save right away
  save();
  applyLook();
  if (name.startsWith('report') || name === 'theme') { render(false); $(`[name="${name}"]${type === 'radio' ? ':checked' : ''}`).focus({ preventScroll: true }); }
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (form.method === 'dialog') return;
  event.preventDefault();
  if (form.id === 'day-form') saveDay();
  if (form.id === 'setup-form') saveSetup();
  if (form.id === 'details-form') {
    for (const [name, value] of new FormData(form)) data.settings[name] = value.trim();
    save('Details saved');
    location.hash = 'settings';
  }
  if (form.id === 'off-form') {
    const { date, reason, type } = Object.fromEntries(new FormData(form));
    const error = !date ? 'Choose a date.' : data.daysOff.some((item) => item.date === date) ? 'That date is already on the list.' : '';
    $('#off-error').textContent = error;
    if (error) return;
    data.daysOff.push({ date, reason: reason.trim() || 'Day off', type });
    save('Day off added');
    render(false);
  }
});

/* ---------- Start ---------- */
addEventListener('hashchange', () => render());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook);

// If the app is open in two tabs, keep them the same.
addEventListener('storage', (event) => { if (event.key === STORAGE_KEY) { data = loadData(); applyLook(); render(false); } });

// Refresh the clock every 20 seconds, and the whole screen on a new day.
let shownDay = today();
setInterval(() => {
  if (today() !== shownDay) { shownDay = today(); if (!app.querySelector('form')) render(false); }
  updateClock();
}, 20000);

applyLook();
render();

// Lets the site work offline and be installed.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
