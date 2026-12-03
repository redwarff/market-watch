import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpySnapshot, loadSymbolSnapshot, type Snapshot } from './dataset.ts';
import { dipFlags, holdBook, runBook, type Book } from './strategy.ts';

const LOOKBACK = 252;
const DIP = 0.05;
const TARGET = 0.03;
const STOP = 0.15;
/** 365 calendar nights leave this fraction of the price result. */
const OVERNIGHT = 0.1;
const DISCOVERY_END = '2018-12-31';
const HOLDOUT_START = '2019-01-01';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

async function main(): Promise<void> {
  const snapshots = [await loadSpySnapshot(dataDir, false), await loadSymbolSnapshot(dataDir, 'GOOG', false)];
  const lines: string[] = [];
  lines.push('Long inside a shallow dip, outside it, and every day, against holding the same tape.');
  lines.push('A dip is a close at least 5% below the highest high of the last 252 sessions.');
  lines.push('Buy the close when the column says so. Sell at +3%, or at -15%. A gap fills at the open.');
  lines.push('A session that reaches both levels sells at the stop. Cash earns nothing while flat.');
  lines.push('365 nights in a position leave 90% of the price result. A weekend is three nights.');
  lines.push('The hold pays that same charge on every night. Every day uses the same exits with no dip filter.');
  lines.push('Profit ratio is the sum of winning trade results divided by the sum of losing ones. Each closed trade counts once.');
  lines.push('Average trade is the mean of those results. An open mark at the window end is left out of both.');
  lines.push('Prices are the study tape. Dividends are in neither the strategy nor the hold.');
  lines.push('The 2019 window is the stretch that suggested the filter. Through 2018 is the other stretch.');
  lines.push('');
  for (const snapshot of snapshots) {
    lines.push(renderSnapshot(snapshot));
    lines.push('');
  }
  const report = lines.join('\n');
  writeFileSync(path.join(dataDir, 'strategy-report.txt'), report);
  console.log(report);
}

function renderSnapshot(snapshot: Snapshot): string {
  const flags = dipFlags(snapshot.bars, LOOKBACK, DIP);
  const ready = flags.map((flag) => flag.ready);
  const outside = flags.map((flag) => flag.ready && !flag.dipping);
  const inside = flags.map((flag) => flag.ready && flag.dipping);
  const first = ready.findIndex((ok) => ok);
  const discoveryEnd = lastIndex(snapshot, first, DISCOVERY_END, true);
  const holdoutStart = snapshot.bars.findIndex((bar, index) => index >= first && bar.date >= HOLDOUT_START);
  const last = snapshot.bars.length - 1;
  const lines = [
    '═'.repeat(88),
    `${snapshot.symbol}  ${snapshot.priceBasis}  sha256 ${snapshot.contentHash.slice(0, 16)}`,
    header(),
    row('through 2018', snapshot, inside, outside, ready, first, discoveryEnd),
    row('from 2019', snapshot, inside, outside, ready, holdoutStart, last),
    row('whole tape', snapshot, inside, outside, ready, first, last),
  ];
  return lines.join('\n');
}

function row(
  label: string,
  snapshot: Snapshot,
  inside: boolean[],
  outside: boolean[],
  ready: boolean[],
  start: number,
  end: number,
): string {
  const books = [
    ['inside the dip', runBook(snapshot.bars, inside, start, end, TARGET, STOP, OVERNIGHT)],
    ['outside the dip', runBook(snapshot.bars, outside, start, end, TARGET, STOP, OVERNIGHT)],
    ['every day', runBook(snapshot.bars, ready, start, end, TARGET, STOP, OVERNIGHT)],
    ['hold', holdBook(snapshot.bars, start, end, OVERNIGHT)],
  ] as const;
  const dates = `${snapshot.bars[start].date} to ${snapshot.bars[end].date}`;
  return [label.padEnd(14) + dates, ...books.map(([name, book]) => `  ${name.padEnd(16)}${cell(book)}`)].join('\n');
}

function cell(book: Book): string {
  const ann = book.annualized == null ? 'n/a' : pct(book.annualized);
  const trades = book.trades.length === 0 ? 'held' : `${book.wins} won, ${book.losses} lost, ${book.marked} open`;
  const quality = book.avgTrade == null ? '' : `, avg ${pct(book.avgTrade)}, ratio ${ratio(book.profitRatio)}`;
  return `${pct(book.totalReturn)} (${ann}/yr, dd ${pct(book.maxDrawdown)}, in ${pct(book.timeInMarket)}, ${trades}${quality})`;
}

function header(): string {
  return 'All four books pay the overnight fee.';
}

function lastIndex(snapshot: Snapshot, first: number, date: string, onOrBefore: boolean): number {
  let found = first;
  for (let i = first; i < snapshot.bars.length; i += 1) {
    if (onOrBefore && snapshot.bars[i].date <= date) found = i;
  }
  return found;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function ratio(value: number | null): string {
  if (value == null) return 'n/a';
  if (!Number.isFinite(value)) return 'no losses';
  return value.toFixed(2);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
