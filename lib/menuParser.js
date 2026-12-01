const XLSX = require('xlsx');

const MEAL_ORDER = ['breakfast', 'lunch', 'snacks', 'dinner'];

const DEFAULT_MEAL_WINDOWS = {
  breakfast: { label: 'Breakfast', start: '07:00', end: '10:00' },
  lunch: { label: 'Lunch', start: '12:00', end: '14:30' },
  snacks: { label: 'Snacks', start: '16:30', end: '18:15' },
  dinner: { label: 'Dinner', start: '19:30', end: '22:00' },
};

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const DAY_ALIASES = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const MONTH_ALIASES = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function makeIsoDate(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  const dayIndex = dt.getUTCDay();
  return {
    date: `${y}-${pad2(m)}-${pad2(d)}`,
    dayIndex,
    dayName: DAY_NAMES[dayIndex],
  };
}

function parseMonthHint(text) {
  if (!text) return null;
  const lower = String(text).toLowerCase();
  let month = null;
  let year = null;

  const yearMatch = lower.match(/\b(20\d{2})\b/);
  if (yearMatch) year = Number(yearMatch[1]);

  for (const [name, num] of Object.entries(MONTH_ALIASES)) {
    const re = new RegExp(`\\b${name}\\b`, 'i');
    if (re.test(lower)) {
      month = num;
      break;
    }
  }

  return month ? { month, year } : null;
}

function parseDayOfWeek(rawText) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .trim()
    .toLowerCase()
    .replace(/[:.,()\[\]-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;
  if (DAY_ALIASES[cleaned] !== undefined) {
    const dayIndex = DAY_ALIASES[cleaned];
    return { dayIndex, dayName: DAY_NAMES[dayIndex] };
  }

  const tokens = cleaned.split(' ');
  if (tokens.length <= 3) {
    for (const token of tokens) {
      if (DAY_ALIASES[token] !== undefined) {
        const dayIndex = DAY_ALIASES[token];
        return { dayIndex, dayName: DAY_NAMES[dayIndex] };
      }
    }
  }
  return null;
}

/**
 * Parses cells like "Tue\n1, 15, 29" or "Wed           2, 16, 30"
 */
function parseMultiDayNumbersCell(rawText) {
  if (!rawText) return null;
  const text = String(rawText).replace(/\r\n/g, '\n').trim();
  const match = text.match(
    /^(sunday|sun|monday|mon|tuesday|tues?|wednesday|weds?|thursday|thurs?|friday|fri|saturday|sat)\b[\s,:;-]*([\d,\s/&-]+)$/i
  );
  if (!match) return null;

  const dayKey = match[1].toLowerCase();
  const dayIndex = DAY_ALIASES[dayKey];
  if (dayIndex === undefined) return null;

  // Reject full dates like "Tue 01-12-2026" or "Tue 01/12/2026"
  if (/\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(match[2])) return null;

  const nums = match[2]
    .split(/[\s,/&]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31);

  if (nums.length === 0) return null;

  return {
    dayIndex,
    dayName: DAY_NAMES[dayIndex],
    dayNumbers: Array.from(new Set(nums)),
  };
}

function parseDateValue(cell, defaultYear) {
  if (!cell) return null;

  if (cell.dateObj) {
    const { y, m, d } = cell.dateObj;
    const res = makeIsoDate(y, m, d);
    if (res) return res;
  }

  const text = (cell.text || '').trim();
  if (!text) return null;

  const stripped = text
    .replace(/\(([^)]*)\)/g, ' ')
    .replace(/\b(monday|mon|tuesday|tues?|wednesday|wed|thursday|thurs?|friday|fri|saturday|sat|sunday|sun)\b/gi, ' ')
    .replace(/[,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. YYYY-MM-DD or YYYY/MM/DD
  let m = stripped.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    const res = makeIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (res) return res;
  }

  // 2. D-M-YYYY or DD/MM/YYYY or D.M.YY (defaults to day-first, switches if month > 12)
  m = stripped.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) {
    let p1 = Number(m[1]);
    let p2 = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    if (p2 > 12 && p1 <= 12) {
      [p1, p2] = [p2, p1];
    }
    const res = makeIsoDate(year, p2, p1);
    if (res) return res;
  }

  // 3. "1 Dec 2026", "01-Dec-2026", "1st December 2026", "1 Dec"
  m = stripped.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-zA-Z]{3,9})(?:[\s,-]+(\d{2,4}))?\b/);
  if (m && MONTH_ALIASES[m[2].toLowerCase()]) {
    const day = Number(m[1]);
    const month = MONTH_ALIASES[m[2].toLowerCase()];
    let year = m[3] ? Number(m[3]) : defaultYear;
    if (year < 100) year += 2000;
    const res = makeIsoDate(year, month, day);
    if (res) return res;
  }

  // 4. "Dec 1 2026" or "December 1st"
  m = stripped.match(/\b([a-zA-Z]{3,9})[\s-]+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,-]+(\d{2,4}))?\b/);
  if (m && MONTH_ALIASES[m[1].toLowerCase()]) {
    const month = MONTH_ALIASES[m[1].toLowerCase()];
    const day = Number(m[2]);
    let year = m[3] ? Number(m[3]) : defaultYear;
    if (year < 100) year += 2000;
    const res = makeIsoDate(year, month, day);
    if (res) return res;
  }

  return null;
}

function parseTimeRange(text, mealKey) {
  if (!text) return null;
  const match = text.match(
    /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|to|–|—)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i
  );
  if (!match) return null;

  const h1 = Number(match[1]);
  const m1 = Number(match[2] || 0);
  const ap1 = match[3] ? match[3].toLowerCase() : null;
  const h2 = Number(match[4]);
  const m2 = Number(match[5] || 0);
  const ap2 = match[6] ? match[6].toLowerCase() : null;

  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;

  const to24 = (h, ap, contextMeal, isEnd, peerAp, peer24) => {
    if (ap === 'am') return h === 12 ? 0 : h;
    if (ap === 'pm') return h === 12 ? 12 : h + 12;
    if (h > 12) return h;

    if (!isEnd && peerAp === 'pm') {
      if (h === 12) return 12;
      if (h < 12 && h <= (peer24 % 12 || 12)) return h + 12;
    }
    if (contextMeal === 'snacks' || contextMeal === 'dinner') {
      return h < 12 ? h + 12 : h;
    }
    if (contextMeal === 'lunch' && h >= 1 && h <= 6) {
      return h + 12;
    }
    return h;
  };

  const end24 = to24(h2, ap2, mealKey, true, null, null);
  const start24 = to24(h1, ap1, mealKey, false, ap2, end24);

  if (start24 * 60 + m1 >= end24 * 60 + m2) return null;
  return {
    start: `${pad2(start24)}:${pad2(m1)}`,
    end: `${pad2(end24)}:${pad2(m2)}`,
  };
}

function parseMealHeader(rawText) {
  if (!rawText) return null;
  const text = String(rawText).replace(/\s+/g, ' ').trim();
  if (!text || text.length > 70) return null;
  if ((text.match(/,/g) || []).length >= 2) return null;

  const base = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*(?:-|to|–|—)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?/gi, ' ')
    .replace(/[:|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  let mealKey = null;
  if (/^(breakfast|bf|b\/f|morning\s*tea|morning\s*meal|nashta)$/.test(base)) {
    mealKey = 'breakfast';
  } else if (/^(lunch|midday|afternoon\s*meal|brunch)$/.test(base)) {
    mealKey = 'lunch';
  } else if (/^(snacks?|evening\s*snacks?|evening\s*tea|high\s*tea|tiffin|evening)$/.test(base)) {
    mealKey = 'snacks';
  } else if (/^(dinner|supper|night\s*meal|night)$/.test(base)) {
    mealKey = 'dinner';
  }

  if (!mealKey) return null;
  const window = parseTimeRange(text, mealKey);
  return { mealKey, window };
}

function splitTopLevelCommas(str) {
  const parts = [];
  let current = '';
  let depth = 0;

  // Keep comma lists inside "Fruit Custard with Apple, Pomegranate, Pineapple" together
  const withIdx = str.search(/\bwith\b/i);

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;

    const afterWith = withIdx !== -1 && i > withIdx;
    if ((ch === ';' || (ch === ',' && !afterWith)) && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function smartCase(str) {
  const letters = str.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 3) {
    const upperCount = (letters.match(/[A-Z]/g) || []).length;
    if (upperCount / letters.length > 0.8) {
      return str
        .toLowerCase()
        .replace(/\b([a-z])/g, (_, c) => c.toUpperCase());
    }
  }
  return str;
}

/**
 * Extracts day-of-month tags like "(1, 29)" or "(15)" from an item when all
 * numbers inside the parentheses belong to the current row's dayNumbers.
 */
function filterItemForDayNumber(item, targetDayNum, rowDayNumbers) {
  if (!targetDayNum || !rowDayNumbers || rowDayNumbers.length <= 1) return item;
  const rowSet = new Set(rowDayNumbers);
  const parenMatches = [...item.matchAll(/\(([\d,\s]+)\)/g)];
  if (parenMatches.length === 0) return item;

  const matchedNums = [];
  for (const m of parenMatches) {
    const nums = m[1]
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n));
    if (nums.length > 0 && nums.every((n) => rowSet.has(n))) {
      matchedNums.push(...nums);
    }
  }

  if (matchedNums.length === 0) return item;
  if (!matchedNums.includes(targetDayNum)) return null;

  // Clean out the day-tag parentheses for that specific date
  return item
    .replace(/\(([\d,\s]+)\)/g, (full, inner) => {
      const nums = inner
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n));
      return nums.length > 0 && nums.every((n) => rowSet.has(n)) ? '' : full;
    })
    .replace(/\s+/g, ' ')
    .replace(/\s+([,-])/g, '$1')
    .trim();
}

function formatDishes(rawValues, options = {}) {
  const { targetDayNum = null, rowDayNumbers = null } = options;
  const items = [];
  const seen = new Set();

  for (const raw of rawValues) {
    if (raw === null || raw === undefined) continue;
    const text = String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = text.split(/[\n|]+/);

    for (const line of lines) {
      const cleanedLine = line.replace(/^[\s•●▪◦*-]+/, '').trim();
      if (!cleanedLine) continue;

      const chunks = splitTopLevelCommas(cleanedLine);
      for (const chunk of chunks) {
        let item = chunk.replace(/\s+/g, ' ').trim();
        if (!item) continue;
        if (/^(-+|_+|\.+|n\/?a|nil|none)$/i.test(item)) continue;

        if (targetDayNum && rowDayNumbers) {
          item = filterItemForDayNumber(item, targetDayNum, rowDayNumbers);
          if (!item) continue;
        }

        const formatted = smartCase(item);
        const dedupeKey = formatted.toLowerCase();
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey);
          items.push(formatted);
        }
      }
    }
  }

  return items;
}

function sheetToGrid(sheet) {
  if (!sheet || !sheet['!ref']) return [];
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const rows = range.e.r - range.s.r + 1;
  const cols = range.e.c - range.s.c + 1;
  if (rows <= 0 || cols <= 0) return [];

  const grid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ text: '', dateObj: null }))
  );

  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (!cell) continue;

      let dateObj = null;
      let text = '';

      if (cell.t === 'd' && cell.v instanceof Date) {
        dateObj = {
          y: cell.v.getFullYear(),
          m: cell.v.getMonth() + 1,
          d: cell.v.getDate(),
        };
        text = cell.w || `${pad2(dateObj.d)}-${pad2(dateObj.m)}-${dateObj.y}`;
      } else if (
        cell.t === 'n' &&
        typeof cell.v === 'number' &&
        cell.v > 20000 &&
        cell.v < 100000 &&
        ((cell.z && XLSX.SSF.is_date(cell.z)) ||
          (cell.w && /\d{1,4}[-/.]\d{1,2}|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(cell.w)))
      ) {
        const parsed = XLSX.SSF.parse_date_code(cell.v);
        if (parsed && parsed.y && parsed.m && parsed.d) {
          dateObj = { y: parsed.y, m: parsed.m, d: parsed.d };
          text = cell.w || `${pad2(parsed.d)}-${pad2(parsed.m)}-${parsed.y}`;
        }
      }

      if (!text) {
        text = cell.w !== undefined ? String(cell.w) : cell.v !== undefined ? String(cell.v) : '';
      }

      grid[r - range.s.r][c - range.s.c] = {
        text: text.trim(),
        dateObj,
      };
    }
  }

  const merges = sheet['!merges'] || [];
  for (const merge of merges) {
    const topR = merge.s.r - range.s.r;
    const leftC = merge.s.c - range.s.c;
    if (topR < 0 || topR >= rows || leftC < 0 || leftC >= cols) continue;
    const source = grid[topR][leftC];
    if (!source || (!source.text && !source.dateObj)) continue;

    for (let r = merge.s.r; r <= merge.e.r; r++) {
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        const rr = r - range.s.r;
        const cc = c - range.s.c;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        if (!grid[rr][cc].text && !grid[rr][cc].dateObj) {
          grid[rr][cc] = { ...source };
        }
      }
    }
  }

  return grid;
}

function emptyMeals() {
  return { breakfast: [], lunch: [], snacks: [], dinner: [] };
}

function isRowEmpty(row) {
  return row.every((c) => !c || (!c.text && !c.dateObj));
}

function isInstructionsRow(row) {
  const joined = row.map((c) => c.text).filter(Boolean).join(' ').trim();
  return /^(mess\s+service\s+instructions|mess\s+instructions|general\s+instructions|instructions|rules)\b/i.test(
    joined
  );
}

function isMenuTitleRow(row) {
  const nonEmpty = row.map((c, idx) => ({ text: c.text, idx })).filter((x) => x.text);
  if (nonEmpty.length === 0 || nonEmpty.length > 2) return null;
  if (nonEmpty[0].idx > 1) return null;

  const text = nonEmpty[0].text;
  if (parseMealHeader(text) || parseMultiDayNumbersCell(text) || parseDayOfWeek(text)) {
    return null;
  }
  if (
    /\bmess\s+menu\b|\bmenu\s+for\b|\bspecial\b|\bspl\b|\bveg\s*(?:&|\/|and)\s*non[-\s]?veg\b|\b(veg|non[-\s]?veg)\s+(mess|menu)\b/i.test(
      text
    )
  ) {
    return text.replace(/\s+/g, ' ').trim();
  }
  return null;
}

function cleanSectionTitle(rawTitle, fallback) {
  if (!rawTitle) return fallback;
  const lower = rawTitle.toLowerCase();
  if (/\b(special|spl)\b/.test(lower)) return 'Special';
  if (/\b(veg|non[-\s]?veg)\b/.test(lower)) return 'Veg / Non-Veg';

  let cleaned = rawTitle
    .replace(/\bfor\s+the\s+month\s+of\s+\w+(\s+\d{4})?/i, '')
    .replace(/\bmess\s+menu\b/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Mess Menu';
  return smartCase(cleaned);
}

function inferMonthAndYearForMultiDay(entries, monthHint, defaultYear, defaultMonth) {
  const targetMonth = (monthHint && monthHint.month) || defaultMonth;
  if (monthHint && monthHint.year) {
    return { month: targetMonth, year: monthHint.year };
  }

  // Find a year near defaultYear where day-of-month + weekday matches!
  const sample = entries.find((e) => e.dayNumbers && e.dayNumbers.length > 0 && e.dayIndex !== null);
  if (sample) {
    const candidateYears = [defaultYear, defaultYear + 1, defaultYear - 1];
    for (const yr of candidateYears) {
      const check = makeIsoDate(yr, targetMonth, sample.dayNumbers[0]);
      if (check && check.dayIndex === sample.dayIndex) {
        return { month: targetMonth, year: yr };
      }
    }
  }
  return { month: targetMonth, year: defaultYear };
}

function detectDateOrDayInRow(row, preferredCols, defaultYear) {
  let dateInfo = null;
  let dayInfo = null;
  let multiDayInfo = null;

  const colsToScan = preferredCols.length ? preferredCols : row.map((_, idx) => idx);

  for (const c of colsToScan) {
    const cell = row[c];
    if (!cell || (!cell.text && !cell.dateObj)) continue;
    if (!multiDayInfo) {
      const md = parseMultiDayNumbersCell(cell.text);
      if (md) multiDayInfo = md;
    }
    if (!dateInfo && !multiDayInfo) {
      const d = parseDateValue(cell, defaultYear);
      if (d) dateInfo = d;
    }
    if (!dayInfo) {
      const dw = parseDayOfWeek(cell.text);
      if (dw) dayInfo = dw;
    }
  }

  if (multiDayInfo) {
    return {
      date: null,
      dayName: multiDayInfo.dayName,
      dayIndex: multiDayInfo.dayIndex,
      dayNumbers: multiDayInfo.dayNumbers,
    };
  }

  if (!dateInfo && !dayInfo) return null;
  return {
    date: dateInfo ? dateInfo.date : null,
    dayName: (dateInfo && dateInfo.dayName) || (dayInfo && dayInfo.dayName) || null,
    dayIndex: dateInfo ? dateInfo.dayIndex : dayInfo ? dayInfo.dayIndex : null,
    dayNumbers: null,
  };
}

function expandRawEntry(raw, monthCtx) {
  if (raw.dayNumbers && raw.dayNumbers.length > 0 && monthCtx) {
    const expanded = [];
    for (const dayNum of raw.dayNumbers) {
      const iso = makeIsoDate(monthCtx.year, monthCtx.month, dayNum);
      if (!iso) continue;
      const meals = emptyMeals();
      let count = 0;
      for (const mealKey of MEAL_ORDER) {
        meals[mealKey] = formatDishes(raw.mealsRaw[mealKey], {
          targetDayNum: dayNum,
          rowDayNumbers: raw.dayNumbers,
        });
        count += meals[mealKey].length;
      }
      if (count > 0) {
        expanded.push({
          date: iso.date,
          dayName: iso.dayName,
          dayIndex: iso.dayIndex,
          meals,
        });
      }
    }
    return expanded;
  }

  const meals = emptyMeals();
  let count = 0;
  for (const mealKey of MEAL_ORDER) {
    meals[mealKey] = formatDishes(raw.mealsRaw[mealKey]);
    count += meals[mealKey].length;
  }
  if (count === 0) return [];
  return [
    {
      date: raw.date,
      dayName: raw.dayName,
      dayIndex: raw.dayIndex,
      meals,
    },
  ];
}

/**
 * Splits a grid into sub-sections whenever repeated meal headers or menu titles appear,
 * and captures any "MESS SERVICE INSTRUCTIONS" blocks separately.
 */
function parseMultiSectionRowTable(grid, defaultYear, defaultMonth, sheetFallbackName = null) {
  const sections = [];
  const mealWindows = {};
  const instructions = [];

  let activeTitle = null;
  let monthHint = null;
  let inInstructions = false;
  let currentSection = null;
  let currentEntry = null;

  const flushSection = () => {
    if (!currentSection) return;
    const rawList = Array.from(currentSection.entriesMap.values());
    const hasMultiDay = rawList.some((r) => r.dayNumbers && r.dayNumbers.length > 0);
    const monthCtx = hasMultiDay
      ? inferMonthAndYearForMultiDay(rawList, currentSection.monthHint || monthHint, defaultYear, defaultMonth)
      : null;

    const map = new Map();
    for (const raw of rawList) {
      const expanded = expandRawEntry(raw, monthCtx);
      mergeEntries(map, expanded);
    }

    const entries = sortEntries(Array.from(map.values()));
    if (entries.length > 0) {
      const fallbackName =
        sections.length === 0 && sheetFallbackName
          ? cleanSectionTitle(sheetFallbackName, `Menu ${sections.length + 1}`)
          : `Menu ${sections.length + 1}`;
      sections.push({
        name: cleanSectionTitle(currentSection.title, fallbackName),
        entries,
      });
    }
    currentSection = null;
    currentEntry = null;
  };

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (isRowEmpty(row)) {
      currentEntry = null;
      continue;
    }

    // Check for menu title banner
    const titleText = isMenuTitleRow(row);
    if (titleText) {
      inInstructions = false;
      activeTitle = titleText;
      const hint = parseMonthHint(titleText);
      if (hint) monthHint = hint;
      continue;
    }

    // Check for instructions header
    if (isInstructionsRow(row)) {
      currentEntry = null;
      inInstructions = true;
      continue;
    }

    // Check for meal header row (Breakfast, Lunch, Snacks, Dinner)
    const foundHeaders = [];
    for (let c = 0; c < row.length; c++) {
      const parsed = parseMealHeader(row[c].text);
      if (parsed) foundHeaders.push({ col: c, ...parsed });
    }

    if (foundHeaders.length >= 2) {
      inInstructions = false;
      flushSection();

      const mealColSet = new Set(foundHeaders.map((m) => m.col));
      const preferredMetaCols = [];
      for (let c = 0; c < row.length; c++) {
        if (mealColSet.has(c)) continue;
        const h = row[c].text.toLowerCase();
        if (/\b(date|day|weekday|timing)\b/.test(h) || c < foundHeaders[0].col) {
          preferredMetaCols.push(c);
        }
      }

      for (const m of foundHeaders) {
        if (m.window) mealWindows[m.mealKey] = m.window;
      }

      currentSection = {
        title: activeTitle,
        monthHint,
        mealCols: foundHeaders,
        preferredMetaCols,
        entriesMap: new Map(),
      };
      activeTitle = null;
      currentEntry = null;
      continue;
    }

    if (inInstructions) {
      const text = row.map((c) => c.text).filter(Boolean).join(' ').trim();
      if (text) {
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed) instructions.push(trimmed);
        }
      }
      continue;
    }

    if (!currentSection) continue;

    const rowMeta = detectDateOrDayInRow(row, currentSection.preferredMetaCols, defaultYear);
    if (rowMeta) {
      const key = rowMeta.date || (rowMeta.dayNumbers ? `${rowMeta.dayName}:${rowMeta.dayNumbers.join(',')}` : `day:${rowMeta.dayName}`);
      if (!currentSection.entriesMap.has(key)) {
        currentSection.entriesMap.set(key, {
          ...rowMeta,
          mealsRaw: { breakfast: [], lunch: [], snacks: [], dinner: [] },
        });
      }
      currentEntry = currentSection.entriesMap.get(key);
    }

    if (!currentEntry) continue;

    for (const m of currentSection.mealCols) {
      const val = row[m.col]?.text;
      if (val) currentEntry.mealsRaw[m.mealKey].push(val);
    }
  }

  flushSection();

  const totalScore = sections.reduce((acc, s) => {
    const items = s.entries.reduce(
      (n, e) => n + MEAL_ORDER.reduce((k, m) => k + e.meals[m].length, 0),
      0
    );
    return acc + s.entries.length * 10 + items;
  }, 0);

  return {
    score: totalScore,
    sections,
    mealWindows,
    instructions,
  };
}

/**
 * Strategy 2: Dates/days are column headers; meals are row labels.
 */
function parseColDateRowMeal(grid, defaultYear) {
  const entries = new Map();
  const mealWindows = {};
  let bestHeaderRow = -1;
  let dateCols = [];

  for (let r = 0; r < Math.min(grid.length, 15); r++) {
    const found = [];
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c];
      const d = parseDateValue(cell, defaultYear);
      const dw = d ? null : parseDayOfWeek(cell.text);
      if (d || dw) {
        found.push({
          col: c,
          date: d ? d.date : null,
          dayName: d ? d.dayName : dw.dayName,
          dayIndex: d ? d.dayIndex : dw.dayIndex,
        });
      }
    }
    if (found.length >= 2 && found.length > dateCols.length) {
      bestHeaderRow = r;
      dateCols = found;
    }
  }

  if (bestHeaderRow === -1) return { score: 0, sections: [], mealWindows, instructions: [] };

  const dateColSet = new Set(dateCols.map((d) => d.col));
  for (const dc of dateCols) {
    const key = dc.date || `day:${dc.dayName}`;
    entries.set(key, {
      date: dc.date,
      dayName: dc.dayName,
      dayIndex: dc.dayIndex,
      mealsRaw: { breakfast: [], lunch: [], snacks: [], dinner: [] },
    });
  }

  let startRow = bestHeaderRow + 1;
  if (startRow < grid.length) {
    let subHits = 0;
    for (const dc of dateCols) {
      const cell = grid[startRow][dc.col];
      const d = parseDateValue(cell, defaultYear);
      const dw = parseDayOfWeek(cell?.text);
      if (d || dw) subHits++;
    }
    if (subHits >= 2) {
      for (const dc of dateCols) {
        const cell = grid[startRow][dc.col];
        const d = parseDateValue(cell, defaultYear);
        if (d) {
          const oldKey = dc.date || `day:${dc.dayName}`;
          const existing = entries.get(oldKey);
          if (existing) {
            entries.delete(oldKey);
            existing.date = d.date;
            existing.dayName = d.dayName;
            existing.dayIndex = d.dayIndex;
            entries.set(d.date, existing);
            dc.date = d.date;
          }
        }
      }
      startRow++;
    }
  }

  let currentMealKey = null;
  for (let r = startRow; r < grid.length; r++) {
    const row = grid[r];
    if (isRowEmpty(row)) continue;
    if (isInstructionsRow(row)) break;

    let rowMeal = null;
    for (let c = 0; c < row.length; c++) {
      if (dateColSet.has(c)) continue;
      const parsed = parseMealHeader(row[c].text);
      if (parsed) {
        rowMeal = parsed;
        break;
      }
    }

    if (rowMeal) {
      currentMealKey = rowMeal.mealKey;
      if (rowMeal.window) mealWindows[rowMeal.mealKey] = rowMeal.window;
    }
    if (!currentMealKey) continue;

    for (const dc of dateCols) {
      const key = dc.date || `day:${dc.dayName}`;
      const entry = entries.get(key);
      const val = row[dc.col]?.text;
      if (entry && val) {
        entry.mealsRaw[currentMealKey].push(val);
      }
    }
  }

  const finalMap = new Map();
  for (const raw of entries.values()) {
    mergeEntries(finalMap, expandRawEntry(raw, null));
  }
  const finalEntries = sortEntries(Array.from(finalMap.values()));
  const items = finalEntries.reduce(
    (n, e) => n + MEAL_ORDER.reduce((k, m) => k + e.meals[m].length, 0),
    0
  );

  return {
    score: finalEntries.length * 10 + items,
    sections: finalEntries.length ? [{ name: 'Mess Menu', entries: finalEntries }] : [],
    mealWindows,
    instructions: [],
  };
}

/**
 * Strategy 3: Vertical stacked blocks (Date/Day header row followed by Meal -> Dishes rows).
 */
function parseStackedBlocks(grid, defaultYear) {
  const entries = new Map();
  const mealWindows = {};
  let currentEntry = null;

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (isRowEmpty(row)) {
      currentEntry = null;
      continue;
    }
    if (isInstructionsRow(row)) break;

    const nonEmpty = row
      .map((cell, col) => ({ cell, col }))
      .filter((x) => x.cell.text || x.cell.dateObj);

    let mealMatch = null;
    let mealCol = -1;
    for (const item of nonEmpty.slice(0, 2)) {
      const parsed = parseMealHeader(item.cell.text);
      if (parsed) {
        mealMatch = parsed;
        mealCol = item.col;
        break;
      }
    }

    const meta = detectDateOrDayInRow(row, [0, 1], defaultYear);
    if (meta && !mealMatch && nonEmpty.length <= 3) {
      const key = meta.date || `day:${meta.dayName}`;
      if (!entries.has(key)) {
        entries.set(key, {
          ...meta,
          mealsRaw: { breakfast: [], lunch: [], snacks: [], dinner: [] },
        });
      }
      currentEntry = entries.get(key);
      continue;
    }

    if (meta && mealMatch) {
      const key = meta.date || `day:${meta.dayName}`;
      if (!entries.has(key)) {
        entries.set(key, {
          ...meta,
          mealsRaw: { breakfast: [], lunch: [], snacks: [], dinner: [] },
        });
      }
      currentEntry = entries.get(key);
    }

    if (currentEntry && mealMatch) {
      if (mealMatch.window) mealWindows[mealMatch.mealKey] = mealMatch.window;
      const dishCells = nonEmpty
        .filter((x) => x.col > mealCol)
        .map((x) => x.cell.text);
      currentEntry.mealsRaw[mealMatch.mealKey].push(...dishCells);
    }
  }

  const finalMap = new Map();
  for (const raw of entries.values()) {
    mergeEntries(finalMap, expandRawEntry(raw, null));
  }
  const finalEntries = sortEntries(Array.from(finalMap.values()));
  const items = finalEntries.reduce(
    (n, e) => n + MEAL_ORDER.reduce((k, m) => k + e.meals[m].length, 0),
    0
  );

  return {
    score: finalEntries.length * 10 + items,
    sections: finalEntries.length ? [{ name: 'Mess Menu', entries: finalEntries }] : [],
    mealWindows,
    instructions: [],
  };
}

function mergeEntries(targetMap, incomingEntries) {
  for (const entry of incomingEntries) {
    const key = entry.date || `day:${entry.dayName}`;
    if (!targetMap.has(key)) {
      targetMap.set(key, {
        date: entry.date,
        dayName: entry.dayName,
        dayIndex: entry.dayIndex,
        meals: {
          breakfast: [...entry.meals.breakfast],
          lunch: [...entry.meals.lunch],
          snacks: [...entry.meals.snacks],
          dinner: [...entry.meals.dinner],
        },
      });
    } else {
      const existing = targetMap.get(key);
      for (const mealKey of MEAL_ORDER) {
        existing.meals[mealKey] = formatDishes([
          ...existing.meals[mealKey],
          ...entry.meals[mealKey],
        ]);
      }
    }
  }
}

function sortEntries(entries) {
  const monFirstOrder = [1, 2, 3, 4, 5, 6, 0];
  return entries.sort((a, b) => {
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    const ai = monFirstOrder.indexOf(a.dayIndex ?? 0);
    const bi = monFirstOrder.indexOf(b.dayIndex ?? 0);
    return ai - bi;
  });
}

function normalizeDishKey(item) {
  return String(item || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function attachSpecialExtras(sections) {
  const specialIdx = sections.findIndex((s) => s.name === 'Special');
  if (specialIdx === -1 || sections.length < 2) {
    return sections;
  }

  const specialSection = sections[specialIdx];
  const baseSections = sections.filter((_, idx) => idx !== specialIdx);
  const base = baseSections[0];

  const specialByKey = new Map();
  for (const entry of specialSection.entries) {
    const key = entry.date || `day:${entry.dayName}`;
    specialByKey.set(key, entry);
  }

  const baseKeys = new Set();
  for (const entry of base.entries) {
    const key = entry.date || `day:${entry.dayName}`;
    baseKeys.add(key);
    const spl = specialByKey.get(key);
    const extras = emptyMeals();
    if (spl) {
      for (const mealKey of MEAL_ORDER) {
        const baseSet = new Set((entry.meals[mealKey] || []).map(normalizeDishKey));
        extras[mealKey] = (spl.meals[mealKey] || []).filter(
          (item) => !baseSet.has(normalizeDishKey(item))
        );
      }
    }
    entry.specialExtras = extras;
  }

  // Include any Special-only dates that were not in the base menu
  for (const [key, spl] of specialByKey.entries()) {
    if (!baseKeys.has(key)) {
      base.entries.push({
        date: spl.date,
        dayName: spl.dayName,
        dayIndex: spl.dayIndex,
        meals: emptyMeals(),
        specialExtras: {
          breakfast: [...spl.meals.breakfast],
          lunch: [...spl.meals.lunch],
          snacks: [...spl.meals.snacks],
          dinner: [...spl.meals.dinner],
        },
      });
    }
  }
  base.entries = sortEntries(base.entries);

  return baseSections;
}

function parseMenuWorkbook(buffer, options = {}) {
  const now = options.now || new Date();
  const defaultYear = options.defaultYear || now.getFullYear();
  const defaultMonth = options.defaultMonth || now.getMonth() + 1;

  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false, raw: true });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('The uploaded file contains no worksheets.');
  }

  const sectionsByName = new Map();
  const mealWindows = JSON.parse(JSON.stringify(DEFAULT_MEAL_WINDOWS));
  const instructions = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const grid = sheetToGrid(sheet);
    if (!grid.length) continue;

    const candidates = [
      parseMultiSectionRowTable(
        grid,
        defaultYear,
        defaultMonth,
        workbook.SheetNames.length > 1 ? sheetName : null
      ),
      parseColDateRowMeal(grid, defaultYear),
      parseStackedBlocks(grid, defaultYear),
    ];

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (best && best.score > 0) {
      for (const sec of best.sections) {
        const secName = sec.name || (workbook.SheetNames.length > 1 ? sheetName : 'Mess Menu');
        if (!sectionsByName.has(secName)) {
          sectionsByName.set(secName, new Map());
        }
        mergeEntries(sectionsByName.get(secName), sec.entries);
      }
      for (const [k, w] of Object.entries(best.mealWindows)) {
        if (mealWindows[k] && w) {
          mealWindows[k] = { ...mealWindows[k], ...w };
        }
      }
      if (best.instructions && best.instructions.length) {
        for (const line of best.instructions) {
          if (!instructions.includes(line)) instructions.push(line);
        }
      }
    }
  }

  const sections = [];
  for (const [name, map] of sectionsByName.entries()) {
    sections.push({
      name,
      entries: sortEntries(Array.from(map.values())),
    });
  }

  if (sections.length === 0) {
    throw new Error(
      'Could not detect any mess menu rows. Ensure the sheet has dates (e.g. 01-12-2026) or days (Monday–Sunday) alongside Breakfast, Lunch, Snacks, and Dinner.'
    );
  }

  const mergedSections = attachSpecialExtras(sections);

  return {
    entries: mergedSections[0].entries,
    sections: mergedSections,
    mealWindows,
    instructions,
    sheetCount: workbook.SheetNames.length,
  };
}

module.exports = {
  MEAL_ORDER,
  DEFAULT_MEAL_WINDOWS,
  parseMenuWorkbook,
  parseDateValue,
  parseDayOfWeek,
  parseMealHeader,
  parseMultiDayNumbersCell,
  formatDishes,
};
