/** FTMO CFD specs for the watch list. Hours are converted to Europe/Prague. */

export const PRAGUE = 'Europe/Prague';

/** MetaTrader charges a percentage swap as an annual rate over a 360-day year. */
export const SWAP_YEAR_DAYS = 360;

/**
 * FTMO charges three nights of swap from Wednesday to Thursday.
 * Their symbols feed does not include the weekday; this follows FTMO's own swap note.
 */
export const TRIPLE_SWAP_DAY = 'Wednesday';

/** A Standard account must be flat before a break longer than this. */
export const HOLD_LIMIT_MINUTES = 120;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Watch symbols whose FTMO ticker is not the same string. */
const ALIASES: Record<string, string> = {
  'GC=F': 'XAU/USD',
  'SI=F': 'XAG/USD',
  'BTC-USD': 'BTCUSD',
  'ETH-USD': 'ETHUSD',
};

export type FtmoSession = { start: string; end: string };

export type FtmoSpec = {
  code: string;
  displayCode: string;
  name: string;
  assetClass: string;
  contractSize: number;
  digits: number;
  swapLong: number;
  swapShort: number;
  swapType: string;
  commission: number;
  commissionType: string;
  leverageStandard: number;
  leverageSwing: number;
  marginPercent: number;
  maxTradeVolume: number;
  active: boolean;
};

export type FtmoCatalog = {
  symbols: FtmoSpec[];
  sessions: Record<string, FtmoSession[]>;
};

/** Percent of notional, and the same cost in dollars per $1,000. */
export type CostRate = {
  percent: number;
  perThousand: number;
};

export type MarketBreak = {
  kind: 'daily' | 'weekend';
  minutes: number;
  /** Extra phrase, such as "before Sunday", when the daily break is not the usual one. */
  label: string;
};

export type HoursSummary = {
  lines: string[];
  breaks: MarketBreak[];
  holdOvernight: boolean;
  holdWeekend: boolean;
};

export type FtmoRow = {
  watchSymbol: string;
  watchName: string;
  price: number | null;
  listed: boolean;
  symbol: string | null;
  name: string | null;
  assetClass: string | null;
  href: string | null;
  hours: string[];
  breaks: string[];
  holding: string | null;
  commission: CostRate | null;
  commissionPerLot: number | null;
  lotNoun: string | null;
  swapLong: CostRate | null;
  swapShort: CostRate | null;
  swapLongRaw: number | null;
  swapShortRaw: number | null;
  swapType: string | null;
  leverage: string | null;
  marginPercent: number | null;
  contract: string | null;
  orderLimit: string | null;
  priceNote: string | null;
  inactive: boolean;
};

export type FtmoPayload = {
  updatedAt: number | null;
  error: string | null;
  rows: FtmoRow[];
};

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function ftmoDisplay(code: string): string {
  return code.replace(/\//g, '');
}

export function ftmoHash(code: string): string {
  return code.replace(/\//g, '-').toLowerCase();
}

/** Pick the FTMO ticker for a watch symbol. Equities usually match; gold and bitcoin do not. */
export function matchFtmoCode(watchSymbol: string, codes: string[]): string | null {
  const index = new Map<string, string>();
  for (const code of codes) {
    const key = normalizeCode(code);
    if (!index.has(key)) index.set(key, code);
  }
  const candidates = [ALIASES[watchSymbol], watchSymbol, watchSymbol.replace(/-USD$/i, 'USD')].filter(
    (value): value is string => Boolean(value),
  );
  for (const candidate of candidates) {
    const hit = index.get(normalizeCode(candidate));
    if (hit) return hit;
  }
  return null;
}

export function contractLabel(spec: Pick<FtmoSpec, 'code' | 'assetClass' | 'contractSize'>): string {
  const code = normalizeCode(spec.code);
  if (spec.assetClass === 'Equities CFD') return '1 share';
  if (code.startsWith('XAU') || code.startsWith('XAG')) return `${spec.contractSize} oz`;
  if (spec.assetClass === 'Crypto CFD') {
    const coin = code.replace(/USD$/, '') || code;
    return spec.contractSize === 1 ? `1 ${coin}` : `${spec.contractSize.toLocaleString('en-US')} ${coin}`;
  }
  return `${spec.contractSize.toLocaleString('en-US')} units`;
}

export function orderLimit(spec: Pick<FtmoSpec, 'code' | 'assetClass' | 'contractSize' | 'maxTradeVolume'>): string {
  const size = spec.maxTradeVolume.toLocaleString('en-US');
  if (spec.assetClass === 'Equities CFD') return `${size} shares / order`;
  if (spec.assetClass === 'Crypto CFD') {
    const coin = normalizeCode(spec.code).replace(/USD$/, '');
    const unit = spec.contractSize === 1 ? coin : `${spec.contractSize} ${coin}`;
    return `${size} ${unit} / order`;
  }
  return `${size} lots / order`;
}

export function formatLeverage(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return `1:${rounded}`;
  const text = rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `1:${text}`;
}

/**
 * Round-trip commission from the figure FTMO prints on the symbols page.
 * Their updates describe that figure as the full in-and-out cost.
 */
export function commissionRate(spec: Pick<FtmoSpec, 'commission' | 'commissionType' | 'contractSize'>, price: number | null): CostRate | null {
  if (spec.commissionType === 'percent') {
    return {
      percent: spec.commission,
      perThousand: (spec.commission / 100) * 1000,
    };
  }
  if (spec.commissionType === 'flat_USD') {
    if (price == null || price <= 0 || spec.contractSize <= 0) return null;
    const notional = price * spec.contractSize;
    return {
      percent: (spec.commission / notional) * 100,
      perThousand: (spec.commission / notional) * 1000,
    };
  }
  return null;
}

/** Dollars charged on one contract at the watch price. Null when the price is missing. */
export function commissionPerLot(
  spec: Pick<FtmoSpec, 'commission' | 'commissionType' | 'contractSize'>,
  price: number | null,
): number | null {
  if (price == null || price <= 0) return null;
  if (spec.commissionType === 'percent') return price * spec.contractSize * (spec.commission / 100);
  if (spec.commissionType === 'flat_USD') return spec.commission;
  return null;
}

/**
 * One night of swap, as a percent of notional and as dollars per $1,000.
 * Points are the nightly charge (point size × contract size). A percentage is an annual rate / 360.
 * The board shows {@link annualSwapPercent} instead of the dollar figure.
 */
export function swapRate(
  raw: number,
  spec: Pick<FtmoSpec, 'swapType' | 'digits' | 'contractSize'>,
  price: number | null,
): CostRate | null {
  if (spec.swapType === 'percentage') {
    const percent = raw / SWAP_YEAR_DAYS;
    return { percent, perThousand: (percent / 100) * 1000 };
  }
  if (spec.swapType !== 'points') return null;
  if (price == null || price <= 0 || spec.contractSize <= 0) return null;
  const dollars = raw * 10 ** -spec.digits * spec.contractSize;
  const notional = price * spec.contractSize;
  return { percent: (dollars / notional) * 100, perThousand: (dollars / notional) * 1000 };
}

/** Annual swap percent on FTMO’s 360-day year, so a point swap compares with a percentage quote. */
export function annualSwapPercent(nightlyPercent: number): number {
  return nightlyPercent * SWAP_YEAR_DAYS;
}

type PragueStamp = { weekday: number; minutes: number; dayKey: string };

function pragueStamp(iso: string): PragueStamp {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: PRAGUE,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(iso))) bag[part.type] = part.value;
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  const weekday = WEEKDAYS.indexOf(bag.weekday as (typeof WEEKDAYS)[number]);
  return {
    weekday: weekday < 0 ? 0 : weekday,
    minutes: hour * 60 + Number(bag.minute),
    dayKey: `${bag.year}-${bag.month}-${bag.day}`,
  };
}

function dayOffset(startKey: string, endKey: string): number {
  const start = Date.parse(`${startKey}T00:00:00Z`);
  const end = Date.parse(`${endKey}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

function hm(minutes: number): string {
  const clamped = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

type Interval = { start: number; end: number };

function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Interval[] = [];
  for (const item of sorted) {
    const last = out[out.length - 1];
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else out.push({ start: item.start, end: item.end });
  }
  return out;
}

function addInterval(map: Map<number, Interval[]>, weekday: number, start: number, end: number) {
  if (end <= start) return;
  const list = map.get(weekday) ?? [];
  list.push({ start, end });
  map.set(weekday, list);
}

/** Open clock times for each weekday, in Europe/Prague. Sessions that cross midnight are split. */
export function summarizeHours(sessions: FtmoSession[]): HoursSummary {
  const byDay = new Map<number, Interval[]>();
  for (const session of sessions) {
    const start = pragueStamp(session.start);
    const end = pragueStamp(session.end);
    const offset = dayOffset(start.dayKey, end.dayKey);
    if (offset <= 0) addInterval(byDay, start.weekday, start.minutes, end.minutes);
    else {
      addInterval(byDay, start.weekday, start.minutes, 1440);
      addInterval(byDay, end.weekday, 0, end.minutes);
    }
  }
  for (const [day, list] of byDay) byDay.set(day, mergeIntervals(list));

  const lines: string[] = [];
  const order = [1, 2, 3, 4, 5, 6, 0];
  let run: number[] = [];
  let signature = '';
  const flush = () => {
    if (run.length === 0) return;
    const first = WEEKDAYS[run[0]];
    const last = WEEKDAYS[run[run.length - 1]];
    const days = run.length === 1 ? first : `${first}–${last}`;
    const text = (byDay.get(run[0]) ?? [])
      .map((interval) => `${hm(interval.start)}–${interval.end === 1440 ? '00:00' : hm(interval.end)}`)
      .join(', ');
    lines.push(`${days} ${text}`);
    run = [];
  };
  for (const day of order) {
    const intervals = byDay.get(day);
    if (!intervals || intervals.length === 0) {
      flush();
      signature = '';
      continue;
    }
    const next = JSON.stringify(intervals);
    if (next === signature) run.push(day);
    else {
      flush();
      signature = next;
      run = [day];
    }
  }
  flush();

  const breaks = marketBreaks(sessions);
  const daily = breaks.filter((item) => item.kind === 'daily');
  const weekend = breaks.filter((item) => item.kind === 'weekend');
  return {
    lines: lines.length > 0 ? lines : ['No hours published'],
    breaks,
    holdOvernight: daily.every((item) => item.minutes <= HOLD_LIMIT_MINUTES),
    holdWeekend: weekend.every((item) => item.minutes <= HOLD_LIMIT_MINUTES),
  };
}

function marketBreaks(sessions: FtmoSession[]): MarketBreak[] {
  const sorted = [...sessions].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (sorted.length < 2) return [];
  const gaps: { ms: number; end: string; start: string }[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    gaps.push({
      ms: Date.parse(sorted[i].start) - Date.parse(sorted[i - 1].end),
      end: sorted[i - 1].end,
      start: sorted[i].start,
    });
  }
  const span = Date.parse(sorted[sorted.length - 1].end) - Date.parse(sorted[0].start);
  if (span >= 4 * 86_400_000) {
    const wrapStart = new Date(Date.parse(sorted[0].start) + 7 * 86_400_000).toISOString();
    gaps.push({
      ms: Date.parse(wrapStart) - Date.parse(sorted[sorted.length - 1].end),
      end: sorted[sorted.length - 1].end,
      start: wrapStart,
    });
  }

  const seen = new Set<string>();
  const breaks: MarketBreak[] = [];
  for (const gap of gaps) {
    if (gap.ms <= 0) continue;
    const minutes = Math.round(gap.ms / 60_000);
    const endDay = pragueStamp(gap.end).weekday;
    const startDay = pragueStamp(gap.start).weekday;
    const weekend =
      minutes > 20 * 60 && (endDay === 5 || endDay === 6) && (startDay === 0 || startDay === 1);
    const label = !weekend && startDay === 0 && minutes > 30 ? 'before Sunday' : '';
    const kind = weekend ? 'weekend' : 'daily';
    const key = `${kind}|${minutes}|${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    breaks.push({ kind, minutes, label });
  }
  return breaks;
}

export function formatDuration(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours <= 0) return `${mins} min`;
  if (mins === 0) return hours === 1 ? '1 h' : `${hours} h`;
  return `${hours} h ${mins} min`;
}

export function breakLine(item: MarketBreak): string {
  const duration = formatDuration(item.minutes);
  if (item.kind === 'weekend') return `Weekend break ${duration}`;
  return item.label ? `Daily break ${duration} ${item.label}` : `Daily break ${duration}`;
}

export function holdingLine(hours: Pick<HoursSummary, 'holdOvernight' | 'holdWeekend'>): string {
  if (hours.holdOvernight && hours.holdWeekend) return 'Overnight and weekend';
  if (hours.holdOvernight) return 'Overnight, not the weekend';
  return 'Flat before the close';
}

export function formatRate(percent: number): string {
  const abs = Math.abs(percent);
  const digits = abs >= 0.1 ? 2 : 4;
  const body = abs
    .toFixed(digits)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
  const sign = percent < 0 ? '−' : '';
  return `${sign}${body}%`;
}

export function formatPerThousand(value: number): string {
  const abs = Math.abs(value);
  const digits = abs >= 0.1 ? 2 : 3;
  const sign = value < 0 ? '−' : '';
  return `${sign}$${abs.toFixed(digits)}`;
}

export function formatPoints(value: number): string {
  const abs = Math.abs(value);
  const text = abs.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const sign = value < 0 ? '−' : '';
  return `${sign}${text}`;
}

function finite(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Turn the FTMO symbols payload into specs and this week's sessions. */
export function catalogFromApi(body: unknown): FtmoCatalog {
  const data = body && typeof body === 'object' && 'data' in body ? (body as { data?: unknown }).data : body;
  const record = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const rawSymbols = Array.isArray(record.symbols) ? record.symbols : [];
  const rawHours = Array.isArray(record.tradingHours) ? record.tradingHours : [];

  const symbols: FtmoSpec[] = [];
  for (const item of rawSymbols) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const code = text(row.code);
    if (!code) continue;
    symbols.push({
      code,
      displayCode: text(row.displayCode) || code,
      name: text(row.name),
      assetClass: text(row.assetClass),
      contractSize: finite(row.contractSize, 1),
      digits: finite(row.digits, 2),
      swapLong: finite(row.swapLong),
      swapShort: finite(row.swapShort),
      swapType: text(row.swapType),
      commission: finite(row.commission),
      commissionType: text(row.commissionType),
      leverageStandard: finite(row.leverageStandard),
      leverageSwing: finite(row.leverageSwing),
      marginPercent: finite(row.marginPercent),
      maxTradeVolume: finite(row.maxTradeVolume),
      active: row.active !== false,
    });
  }

  const sessions: Record<string, FtmoSession[]> = {};
  for (const item of rawHours) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const code = text(row.symbolCode);
    const start = text(row.start);
    const end = text(row.end);
    if (!code || !start || !end) continue;
    const list = sessions[code] ?? [];
    list.push({ start, end });
    sessions[code] = list;
  }
  return { symbols, sessions };
}
