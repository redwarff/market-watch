/** Weekday trading sessions for gold, US stocks, and US indexes, in Czech time and EET. */

export const PRAGUE = 'Europe/Prague';
/** EU Eastern Time. Stays one hour ahead of Prague, including daylight saving. */
export const EET = 'Europe/Helsinki';
const NEW_YORK = 'America/New_York';
const LONDON = 'Europe/London';
const TOKYO = 'Asia/Tokyo';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DAY = 24 * 60;
const WEEKDAY_START = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const GLOBEX_START = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

export type SessionTone =
  | 'tokyo'
  | 'london'
  | 'newyork'
  | 'overlap'
  | 'pre'
  | 'cash'
  | 'post'
  | 'market'
  | 'futures';

export type SessionSpan = { start: number; end: number };

export type SessionRow = {
  id: string;
  group: string;
  label: string;
  hint: string;
  tone: SessionTone;
  /** Minutes from Czech midnight, clipped to the chart day. */
  spans: SessionSpan[];
  czech: string;
  eet: string;
  active: boolean;
};

export type SessionMark = {
  id: string;
  label: string;
  minutes: number;
  czech: string;
  eet: string;
};

export type SessionChart = {
  dateLabel: string;
  /** The chart day is today's Prague calendar day. */
  live: boolean;
  /** US and Europe are on different daylight-saving settings for this chart day. */
  mismatch: boolean;
  nowMinutes: number | null;
  rows: SessionRow[];
  marks: SessionMark[];
};

type Ymd = { year: number; month: number; day: number };

type ClockParts = Ymd & { hour: number; minute: number };

type Spec = {
  id: string;
  group: string;
  label: string;
  hint: string;
  tone: SessionTone;
  zone: string;
  start: [number, number];
  end: [number, number];
  /** End is on the next civil day in `zone`, so a 17:00 close follows an 18:00 open. */
  endsNextDay?: boolean;
  days: string[];
};

const SPECS: Spec[] = [
  {
    id: 'tokyo',
    group: 'Gold',
    label: 'Tokyo',
    hint: 'Usually the quietest part of the gold day.',
    tone: 'tokyo',
    zone: TOKYO,
    start: [9, 0],
    end: [18, 0],
    days: WEEKDAY_START,
  },
  {
    id: 'london',
    group: 'Gold',
    label: 'London',
    hint: 'OTC gold. Liquidity picks up, including the LBMA auctions.',
    tone: 'london',
    zone: LONDON,
    start: [8, 0],
    end: [17, 0],
    days: WEEKDAY_START,
  },
  {
    id: 'newyork',
    group: 'Gold',
    label: 'New York',
    hint: 'US data, the stock open, and COMEX gold.',
    tone: 'newyork',
    zone: NEW_YORK,
    start: [8, 0],
    end: [17, 0],
    days: WEEKDAY_START,
  },
  {
    id: 'open',
    group: 'Gold',
    label: 'Open',
    hint: 'Spot gold follows COMEX: Sunday 18:00 to Friday 17:00 New York, with a one-hour break.',
    tone: 'market',
    zone: NEW_YORK,
    start: [18, 0],
    end: [17, 0],
    endsNextDay: true,
    days: GLOBEX_START,
  },
  {
    id: 'pre',
    group: 'US stocks',
    label: 'Pre-market',
    hint: 'NYSE and Nasdaq extended hours before the open. Thinner than the regular session.',
    tone: 'pre',
    zone: NEW_YORK,
    start: [4, 0],
    end: [9, 30],
    days: WEEKDAY_START,
  },
  {
    id: 'regular',
    group: 'US stocks',
    label: 'Regular',
    hint: 'NYSE and Nasdaq cash session. Almost all stock volume trades here.',
    tone: 'cash',
    zone: NEW_YORK,
    start: [9, 30],
    end: [16, 0],
    days: WEEKDAY_START,
  },
  {
    id: 'after',
    group: 'US stocks',
    label: 'After-hours',
    hint: 'NYSE and Nasdaq extended hours after the close.',
    tone: 'post',
    zone: NEW_YORK,
    start: [16, 0],
    end: [20, 0],
    days: WEEKDAY_START,
  },
  {
    id: 'futures',
    group: 'Indexes',
    label: 'Futures',
    hint: 'ES, NQ, YM, RTY, and most index CFDs. Same week as COMEX gold.',
    tone: 'futures',
    zone: NEW_YORK,
    start: [18, 0],
    end: [17, 0],
    endsNextDay: true,
    days: GLOBEX_START,
  },
];

const MARKS: Array<{ id: string; label: string; zone: string; time: [number, number] }> = [
  { id: 'lbma-am', label: 'LBMA morning auction', zone: LONDON, time: [10, 30] },
  { id: 'us-data', label: 'Typical US data', zone: NEW_YORK, time: [8, 30] },
  { id: 'cash-open', label: 'US cash open', zone: NEW_YORK, time: [9, 30] },
  { id: 'lbma-pm', label: 'LBMA afternoon auction', zone: LONDON, time: [15, 0] },
  { id: 'comex', label: 'COMEX gold settlement', zone: NEW_YORK, time: [13, 30] },
];

export function buildSessionChart(now = new Date()): SessionChart {
  const anchor = anchorFor(now);
  const midnight = zonedTime(anchor.ymd, 0, 0, PRAGUE).getTime();
  const built = SPECS.map((spec) => rowFromSpec(spec, anchor.ymd, midnight, now));
  const london = built.find((row) => row.id === 'london');
  const ny = built.find((row) => row.id === 'newyork');
  const overlap = london && ny ? overlapRow(london, ny, midnight, now) : null;
  const regular = built.find((row) => row.id === 'regular');
  const rows = built.flatMap((row) => {
    if (row.id === 'newyork' && overlap) return [row, overlap];
    if (row.id === 'futures' && regular) return [row, cashRow(regular)];
    return [row];
  });
  const sample = zonedTime(anchor.ymd, 12, 0, PRAGUE);
  const nowMinutes = anchor.live ? minutesOn(now, midnight) : null;
  return {
    dateLabel: new Intl.DateTimeFormat('en-GB', {
      timeZone: PRAGUE,
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(sample),
    live: anchor.live,
    mismatch: zoneOffsetMinutes(sample, PRAGUE) - zoneOffsetMinutes(sample, NEW_YORK) !== 6 * 60,
    nowMinutes,
    rows: rows.map((row) => ({ ...row, active: contains(row.spans, nowMinutes) })),
    marks: MARKS.flatMap((mark) => {
      const at = zonedTime(anchor.ymd, mark.time[0], mark.time[1], mark.zone).getTime();
      const minutes = minutesOn(new Date(at), midnight);
      if (minutes == null) return [];
      return [{ id: mark.id, label: mark.label, minutes, czech: clock(at, PRAGUE), eet: clock(at, EET) }];
    }).sort((a, b) => a.minutes - b.minutes),
  };
}

function rowFromSpec(spec: Spec, anchor: Ymd, midnight: number, now: Date): SessionRow {
  const spans = collectSpans(spec, anchor, midnight);
  const own = occurrence(anchor, spec);
  const window = !spec.endsNextDay && own ? { start: own.start, end: own.end } : null;
  const labels = window ? formatInstant(window.start, window.end) : formatSpans(spans, midnight);
  return {
    id: spec.id,
    group: spec.group,
    label: spec.label,
    hint: spec.hint,
    tone: spec.tone,
    spans,
    czech: labels.czech,
    eet: labels.eet,
    active: contains(spans, minutesOn(now, midnight)),
  };
}

function overlapRow(london: SessionRow, ny: SessionRow, midnight: number, now: Date): SessionRow {
  const spans = intersect(london.spans, ny.spans);
  const labels = formatSpans(spans, midnight);
  return {
    id: 'overlap',
    group: 'Gold',
    label: 'Overlap',
    hint: 'London and New York together. The busiest part of the gold day.',
    tone: 'overlap',
    spans,
    czech: labels.czech,
    eet: labels.eet,
    active: contains(spans, minutesOn(now, midnight)),
  };
}

function cashRow(regular: SessionRow): SessionRow {
  return {
    ...regular,
    id: 'cash',
    group: 'Indexes',
    label: 'Cash',
    hint: 'S&P 500, Nasdaq-100, and Dow cash indexes. Same hours as the stock session.',
    tone: 'cash',
    active: regular.active,
  };
}

function collectSpans(spec: Spec, anchor: Ymd, midnight: number): SessionSpan[] {
  const spans: SessionSpan[] = [];
  for (const shift of [-1, 0, 1]) {
    const occ = occurrence(addDays(anchor, shift), spec);
    if (occ) spans.push(...clip(occ.start, occ.end, midnight));
  }
  return merge(spans);
}

function occurrence(day: Ymd, spec: Spec): { start: number; end: number } | null {
  if (!spec.days.includes(civilWeekday(day))) return null;
  const start = zonedTime(day, spec.start[0], spec.start[1], spec.zone).getTime();
  const endDay = spec.endsNextDay ? addDays(day, 1) : day;
  const end = zonedTime(endDay, spec.end[0], spec.end[1], spec.zone).getTime();
  return { start, end };
}

function anchorFor(now: Date): { ymd: Ymd; live: boolean } {
  const parts = partsInZone(now, PRAGUE);
  const ymd = { year: parts.year, month: parts.month, day: parts.day };
  const weekday = civilWeekday(ymd);
  if (weekday === 'Sat') return { ymd: addDays(ymd, 2), live: false };
  if (weekday === 'Sun') return { ymd: addDays(ymd, 1), live: false };
  return { ymd, live: true };
}

function formatSpans(spans: SessionSpan[], midnight: number): { czech: string; eet: string } {
  const windows = logicalWindows(spans);
  if (windows.length === 0) return { czech: '—', eet: '—' };
  const czech = windows.map((window) => formatInstant(midnight + window.start * 60_000, midnight + window.end * 60_000).czech);
  const eet = windows.map((window) => formatInstant(midnight + window.start * 60_000, midnight + window.end * 60_000).eet);
  return { czech: czech.join(' · '), eet: eet.join(' · ') };
}

/** A session that only wraps the chart edge becomes one overnight window. A short gap stays a break. */
function logicalWindows(spans: SessionSpan[]): Array<{ start: number; end: number }> {
  if (spans.length === 2 && spans[0].start === 0 && spans[1].end === DAY) {
    const gap = spans[1].start - spans[0].end;
    if (gap > 180) return [{ start: spans[1].start, end: DAY + spans[0].end }];
  }
  return spans.map((span) => ({ start: span.start, end: span.end }));
}

function formatInstant(startUtc: number, endUtc: number): { czech: string; eet: string } {
  return {
    czech: `${clock(startUtc, PRAGUE)}–${clock(endUtc, PRAGUE)}`,
    eet: `${clock(startUtc, EET)}–${clock(endUtc, EET)}`,
  };
}

function clock(utc: number, zone: string): string {
  const parts = partsInZone(new Date(utc), zone);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

function contains(spans: SessionSpan[], minutes: number | null): boolean {
  if (minutes == null) return false;
  return spans.some((span) => minutes >= span.start && minutes < span.end);
}

function minutesOn(now: Date, midnight: number): number | null {
  const minutes = Math.floor((now.getTime() - midnight) / 60_000);
  if (minutes < 0 || minutes >= DAY) return null;
  return minutes;
}

function clip(startUtc: number, endUtc: number, midnight: number): SessionSpan[] {
  const from = Math.max(startUtc, midnight);
  const to = Math.min(endUtc, midnight + DAY * 60_000);
  if (to <= from) return [];
  return [{ start: Math.round((from - midnight) / 60_000), end: Math.round((to - midnight) / 60_000) }];
}

function intersect(left: SessionSpan[], right: SessionSpan[]): SessionSpan[] {
  const spans: SessionSpan[] = [];
  for (const a of left) {
    for (const b of right) {
      const start = Math.max(a.start, b.start);
      const end = Math.min(a.end, b.end);
      if (end > start) spans.push({ start, end });
    }
  }
  return merge(spans);
}

function merge(spans: SessionSpan[]): SessionSpan[] {
  const sorted = spans.filter((span) => span.end > span.start).sort((a, b) => a.start - b.start);
  const out: SessionSpan[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else out.push({ ...span });
  }
  return out;
}

function zoneOffsetMinutes(date: Date, zone: string): number {
  const parts = partsInZone(date, zone);
  const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return Math.round((shown - date.getTime()) / 60_000);
}

function partsInZone(date: Date, timeZone: string): ClockParts & { weekday: string } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) bag[part.type] = part.value;
  let hour = Number(bag.hour);
  let year = Number(bag.year);
  let month = Number(bag.month);
  let day = Number(bag.day);
  if (hour === 24) {
    hour = 0;
    const next = addDays({ year, month, day }, 1);
    year = next.year;
    month = next.month;
    day = next.day;
  }
  return { year, month, day, hour, minute: Number(bag.minute), weekday: bag.weekday ?? '' };
}

/** UTC instant at which `zone` shows that civil clock time. */
function zonedTime(day: Ymd, hour: number, minute: number, zone: string): Date {
  const wanted = Date.UTC(day.year, day.month - 1, day.day, hour, minute);
  let utc = wanted;
  for (let pass = 0; pass < 3; pass++) {
    const shown = partsInZone(new Date(utc), zone);
    const shownUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute);
    const diff = shownUtc - wanted;
    if (diff === 0) break;
    utc -= diff;
  }
  return new Date(utc);
}

function civilWeekday(day: Ymd): string {
  return WEEKDAYS[new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay()] ?? 'Sun';
}

function addDays(day: Ymd, count: number): Ymd {
  const next = new Date(Date.UTC(day.year, day.month - 1, day.day + count));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
