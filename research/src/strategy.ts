import type { Bar } from './types.ts';

export type ExitReason = 'target' | 'stop' | 'gap-target' | 'gap-stop' | 'tie-stop' | 'mark';

export type Trade = {
  entryDate: string;
  entryIndex: number;
  entryPrice: number;
  exitDate: string;
  exitIndex: number;
  exitPrice: number;
  reason: ExitReason;
  ret: number;
};

export type Book = {
  start: string;
  end: string;
  trades: Trade[];
  totalReturn: number;
  annualized: number | null;
  maxDrawdown: number;
  /** Share of sessions with a position on. */
  timeInMarket: number;
  wins: number;
  losses: number;
  marked: number;
  /** Mean result of closed trades. Each trade counts once. */
  avgTrade: number | null;
  /** Sum of winning trade results divided by the sum of losing ones. */
  profitRatio: number | null;
};

/** Close is at least `level` below the highest high of the last `sessions` bars, including today. */
export function dipFlags(bars: Bar[], sessions: number, level: number): { ready: boolean; dipping: boolean }[] {
  return bars.map((_, index) => {
    if (index + 1 < sessions) return { ready: false, dipping: false };
    let peak = 0;
    for (let j = index - sessions + 1; j <= index; j += 1) peak = Math.max(peak, bars[j].high);
    const close = bars[index].close;
    if (!(close > 0) || !(peak > 0)) return { ready: true, dipping: false };
    return { ready: true, dipping: 1 - close / peak >= level - 1e-12 };
  });
}

/**
 * Long-only book. A true `mayEnter` close opens the position at that close.
 * Later bars fill a target or a stop. A gap through a level fills at the open.
 * A bar that spans both levels fills the stop. An open trade at `end` is marked at the close.
 * Cash earns nothing while flat. The next entry may be the close of the exit session.
 * Each calendar night the position is open scales it by `(1 - overnightAnnual) ^ (1/365)`.
 * 365 nights leave `1 - overnightAnnual` of the price result. A weekend is three nights.
 */
export function runBook(
  bars: Bar[],
  mayEnter: boolean[],
  start: number,
  end: number,
  targetFrac: number,
  stopFrac: number,
  overnightAnnual = 0,
): Book {
  const trades: Trade[] = [];
  let equity = 1;
  let peakEquity = 1;
  let maxDrawdown = 0;
  let inMarket = 0;
  const sessions = Math.max(1, end - start + 1);
  let open: { index: number; price: number; equity: number } | null = null;

  const note = (mark: number) => {
    peakEquity = Math.max(peakEquity, mark);
    maxDrawdown = Math.min(maxDrawdown, mark / peakEquity - 1);
  };

  for (let i = start; i <= end; i += 1) {
    let held = false;
    if (open && i > open.index) {
      const exit = fillBar(bars[i], open.price * (1 + targetFrac), open.price * (1 - stopFrac));
      const finished = exit != null || i === end;
      if (finished) {
        const price = exit?.price ?? bars[i].close;
        const reason = exit?.reason ?? 'mark';
        const nights = calendarNights(bars[open.index].date, bars[i].date);
        const ret = (price / open.price) * overnightFactor(nights, overnightAnnual) - 1;
        equity = open.equity * (1 + ret);
        trades.push({
          entryDate: bars[open.index].date,
          entryIndex: open.index,
          entryPrice: open.price,
          exitDate: bars[i].date,
          exitIndex: i,
          exitPrice: price,
          reason,
          ret,
        });
        open = null;
      }
      held = true;
      note(equity);
    }
    if (!open && mayEnter[i] && i < end && bars[i].close > 0) {
      open = { index: i, price: bars[i].close, equity };
      held = true;
      note(equity);
    }
    if (!held) note(equity);
    if (held) inMarket += 1;
  }

  const closed = trades.filter((trade) => trade.reason !== 'mark');
  const wins = closed.filter((trade) => trade.ret > 0).length;
  const losses = closed.filter((trade) => trade.ret <= 0).length;
  const marked = trades.filter((trade) => trade.reason === 'mark').length;
  const quality = tradeQuality(closed);
  return {
    start: bars[start].date,
    end: bars[end].date,
    trades,
    totalReturn: equity - 1,
    annualized: annualized(equity - 1, bars[start].date, bars[end].date),
    maxDrawdown,
    timeInMarket: inMarket / sessions,
    wins,
    losses,
    marked,
    avgTrade: quality.avgTrade,
    profitRatio: quality.profitRatio,
  };
}

/** Close-to-close holding from `start` through `end`, with the same overnight charge as a trade. */
export function holdBook(bars: Bar[], start: number, end: number, overnightAnnual = 0): Book {
  let equity = 1;
  let peak = 1;
  let maxDrawdown = 0;
  for (let i = start; i <= end; i += 1) {
    const nights = calendarNights(bars[start].date, bars[i].date);
    equity = (bars[i].close / bars[start].close) * overnightFactor(nights, overnightAnnual);
    peak = Math.max(peak, equity);
    maxDrawdown = Math.min(maxDrawdown, equity / peak - 1);
  }
  const totalReturn = equity - 1;
  return {
    start: bars[start].date,
    end: bars[end].date,
    trades: [],
    totalReturn,
    annualized: annualized(totalReturn, bars[start].date, bars[end].date),
    maxDrawdown,
    timeInMarket: 1,
    wins: 0,
    losses: 0,
    marked: 0,
    avgTrade: null,
    profitRatio: null,
  };
}

/** Closed trades only. The ratio does not grow just because a book takes more trades. */
export function tradeQuality(trades: Trade[]): { avgTrade: number | null; profitRatio: number | null } {
  if (trades.length === 0) return { avgTrade: null, profitRatio: null };
  const avgTrade = trades.reduce((sum, trade) => sum + trade.ret, 0) / trades.length;
  const won = trades.reduce((sum, trade) => sum + (trade.ret > 0 ? trade.ret : 0), 0);
  const lost = trades.reduce((sum, trade) => sum + (trade.ret < 0 ? -trade.ret : 0), 0);
  const profitRatio = lost > 0 ? won / lost : won > 0 ? Number.POSITIVE_INFINITY : null;
  return { avgTrade, profitRatio };
}

export function annualized(totalReturn: number, start: string, end: string): number | null {
  const years = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / (365.25 * 24 * 60 * 60 * 1000);
  if (!(years > 0) || totalReturn <= -1) return null;
  return (1 + totalReturn) ** (1 / years) - 1;
}

function overnightFactor(nights: number, annual: number): number {
  if (nights === 0 || annual === 0) return 1;
  return (1 - annual) ** (nights / 365);
}

function calendarNights(entry: string, exit: string): number {
  const ms = Date.parse(`${exit}T00:00:00Z`) - Date.parse(`${entry}T00:00:00Z`);
  return Math.max(0, Math.round(ms / (24 * 60 * 60 * 1000)));
}

function fillBar(bar: Bar, target: number, stop: number): { price: number; reason: ExitReason } | null {
  if (bar.open <= stop) return { price: bar.open, reason: 'gap-stop' };
  if (bar.open >= target) return { price: bar.open, reason: 'gap-target' };
  const hitStop = bar.low <= stop;
  const hitTarget = bar.high >= target;
  if (hitStop && hitTarget) return { price: stop, reason: 'tie-stop' };
  if (hitStop) return { price: stop, reason: 'stop' };
  if (hitTarget) return { price: target, reason: 'target' };
  return null;
}
