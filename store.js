// store.js: saves and loads everything in the browser (localStorage).

const STORAGE_KEY = 'ojt-tracker';

const DEFAULTS = {
  setupDone: false,
  tutorialDone: false,
  settings: {
    // Hours and shift
    requiredHours: 480,
    startDate: '',
    company: '',
    shiftStart: '08:00',
    shiftEnd: '17:00',
    breakMinutes: 60,
    workDays: [1, 2, 3, 4, 5], // 0 = Sunday, 6 = Saturday
    countEarly: false,
    countOvertime: false,
    // Report details
    name: '',
    school: '',
    program: '',
    supervisor: '',
    // Appearance
    theme: 'system',
    accent: 'pine',
    font: 'clean',
    size: 'medium',
    corners: 'soft',
    // What to show
    showProgress: true,
    showFinish: true,
    showNote: true,
    showWeek: false,
    reportWork: true,
    reportTotal: true,
    reportSignatures: true,
    reportLate: false,
    reportPaper: 'a4', // a4, letter, legal or long
    lastBackup: ''
  },
  // One record per date, for example:
  // '2027-02-09': { status: 'present', in: '08:00', breakStart: '12:00', breakMinutes: 60, out: '17:20', note: '...' }
  days: {},
  // For example: { date: '2027-03-26', reason: 'Good Friday', type: 'holiday' }
  daysOff: []
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Keeps only values we understand, so a damaged backup can't break the app.
function cleanData(raw) {
  const data = structuredClone(DEFAULTS);
  if (!isObject(raw)) return data;
  data.setupDone = raw.setupDone === true;
  data.tutorialDone = raw.tutorialDone === true;

  if (isObject(raw.settings)) {
    for (const key of Object.keys(data.settings)) {
      if (typeof raw.settings[key] === typeof data.settings[key]) data.settings[key] = raw.settings[key];
    }
    const s = data.settings;
    s.workDays = Array.isArray(s.workDays) ? s.workDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [1, 2, 3, 4, 5];
    if (!(s.requiredHours > 0)) s.requiredHours = 480;
    if (!(s.breakMinutes >= 0)) s.breakMinutes = 60;
    if (!isTime(s.shiftStart)) s.shiftStart = '08:00';
    if (!isTime(s.shiftEnd)) s.shiftEnd = '17:00';
    if (!isDate(s.startDate)) s.startDate = '';
  }

  if (isObject(raw.days)) {
    for (const [date, day] of Object.entries(raw.days)) {
      if (!isDate(date) || !isObject(day)) continue;
      const clean = {};
      if (['present', 'half', 'absent', 'off'].includes(day.status)) clean.status = day.status;
      for (const key of ['in', 'breakStart', 'out']) if (isTime(day[key])) clean[key] = day[key];
      if (day.breakMinutes >= 0) clean.breakMinutes = Number(day.breakMinutes);
      if (typeof day.note === 'string') clean.note = day.note;
      data.days[date] = clean;
    }
  }

  if (Array.isArray(raw.daysOff)) {
    data.daysOff = raw.daysOff
      .filter((item) => isObject(item) && isDate(item.date))
      .map((item) => ({ date: item.date, reason: String(item.reason || 'Day off'), type: item.type === 'absence' ? 'absence' : 'holiday' }));
  }
  return data;
}

function loadData() {
  try {
    return cleanData(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return structuredClone(DEFAULTS);
  }
}

// Returns false if the browser refused to save (for example, storage is full).
function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

// Downloads all records as one file.
function downloadBackup(fileName) {
  const file = new Blob([JSON.stringify({ app: STORAGE_KEY, ...data }, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Reads a backup file. Throws an error if it isn't one of ours.
async function readBackup(file) {
  const raw = JSON.parse(await file.text());
  if (!isObject(raw) || raw.app !== STORAGE_KEY) throw new Error('Not an OJT Tracker backup');
  return cleanData(raw);
}

let data = loadData();
