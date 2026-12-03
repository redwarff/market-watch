import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDrawdown } from './barrier-report.ts';
import { runDrawdownStudy } from './barrier.ts';
import { loadSymbolSnapshot, type Snapshot } from './dataset.ts';
import { renderRecovery } from './recovery-report.ts';
import { runRecoveryStudy } from './recovery.ts';
import { openLedger, saveDrawdown, saveRecovery } from './store.ts';

/** Class C Google (GOOG) carries the listing back to 2004. Class A (GOOGL) starts in 2014. */
const NAMES = [
  { symbol: 'AMZN', label: 'Amazon' },
  { symbol: 'GOOG', label: 'Google' },
  { symbol: 'META', label: 'Meta' },
] as const;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

async function main(): Promise<void> {
  const refresh = process.argv.includes('--refresh');
  const sections: string[] = [];
  sections.push('Same two dip rules on Amazon, Google, and Meta.');
  sections.push('Discovery entries run through 2018-12-31. Holdout entries start 2019-01-01.');
  sections.push('Google is the GOOG tape, the class that reaches the 2004 listing. GOOGL starts in 2014.');
  sections.push('Meta is the META tape, which includes the 2012 listing under the old FB ticker.');
  sections.push('These are the rules already run on SPY, repeated on three more tapes.');
  sections.push('');

  mkdirSync(dataDir, { recursive: true });
  const db = openLedger(path.join(dataDir, 'ledger.sqlite'));
  try {
    for (const name of NAMES) {
      const snapshot = await loadSymbolSnapshot(dataDir, name.symbol, refresh);
      const searchId = randomUUID();
      const createdAt = new Date().toISOString();
      const drawdown = runDrawdownStudy(snapshot.bars);
      const recovery = runRecoveryStudy(snapshot.bars);
      saveDrawdown(db, searchId, snapshot, drawdown, createdAt);
      saveRecovery(db, searchId, snapshot, recovery, createdAt);
      sections.push(preamble(name.label, snapshot, searchId));
      sections.push(renderDrawdown(snapshot, drawdown, searchId));
      sections.push('');
      sections.push(renderRecovery(snapshot, recovery, searchId));
      sections.push('');
    }
  } finally {
    db.close();
  }

  const report = sections.join('\n');
  writeFileSync(path.join(dataDir, 'names-report.txt'), report);
  console.log(report);
}

function preamble(label: string, snapshot: Snapshot, searchId: string): string {
  const splits =
    snapshot.splits.length === 0
      ? 'no splits'
      : snapshot.splits
          .map((split) => `${split.date} ${split.numerator}-for-${split.denominator}`)
          .sort()
          .join(', ');
  return [
    '═'.repeat(88),
    `${label} (${snapshot.symbol})`,
    `${snapshot.bars.length} sessions, ${snapshot.bars[0].date} to ${snapshot.bars[snapshot.bars.length - 1].date}`,
    `prices ${snapshot.priceBasis}; splits: ${splits}`,
    `dividends recorded ${snapshot.dividendCount}; sha256 ${snapshot.contentHash.slice(0, 16)}; search ${searchId}`,
    '',
  ].join('\n');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
