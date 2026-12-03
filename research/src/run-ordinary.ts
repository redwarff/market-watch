import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpySnapshot, loadSymbolSnapshot, type Snapshot } from './dataset.ts';
import { medianDownFraction, ordinarySplit } from './ordinary.ts';
import { runRecoveryStudy, type RecoveryCell, type RecoveryWindow } from './recovery.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

async function main(): Promise<void> {
  const snapshots = [
    await loadSpySnapshot(dataDir, false),
    await loadSymbolSnapshot(dataDir, 'AMZN', false),
    await loadSymbolSnapshot(dataDir, 'GOOG', false),
    await loadSymbolSnapshot(dataDir, 'META', false),
  ];
  const lines: string[] = [];
  lines.push('Dip entries against ordinary days with the same up and down distances.');
  lines.push('Up is 3% above the close. Down is the median percent the dip entries still had to fall to reach 20% under the high.');
  lines.push('Ordinary entries walk forward through the window. The next one starts the session after the previous path finishes.');
  lines.push('');
  for (const snapshot of snapshots) {
    const study = runRecoveryStudy(snapshot.bars);
    const holdoutIndex = Math.max(0, snapshot.bars.findIndex((bar) => bar.date >= study.holdoutStart));
    lines.push('═'.repeat(88));
    lines.push(`${snapshot.symbol}  ${snapshot.priceBasis}  sha256 ${snapshot.contentHash.slice(0, 16)}`);
    for (const rangeId of ['1-month', '12-month', 'all-time']) {
      lines.push('');
      lines.push(rangeId);
      lines.push('  depth   window      dip          ordinary     distance   down%   ordinary paths');
      for (const cell of study.cells.filter((item) => item.rangeId === rangeId && item.live)) {
        lines.push(row(snapshot, cell, 'discovery', 252, study.discoveryEnd));
        lines.push(row(snapshot, cell, 'holdout', holdoutIndex, null));
      }
    }
    lines.push('');
  }
  const report = lines.join('\n');
  writeFileSync(path.join(dataDir, 'ordinary-report.txt'), report);
  console.log(report);
}

function row(snapshot: Snapshot, cell: RecoveryCell, name: 'discovery' | 'holdout', start: number, end: string | null): string {
  const window: RecoveryWindow = cell[name];
  const down = medianDownFraction(window.events);
  const depth = `${Math.round(cell.level * 100)}%`.padStart(4);
  if (down == null || window.decisive === 0) {
    return `  ${depth}   ${name.padEnd(10)}  no race`;
  }
  const ordinary = ordinarySplit(snapshot.bars, start, end, down);
  const dip = factor(window.factor);
  const plain = factor(ordinary.factor);
  const distance = factor(window.nullFactor);
  const downText = `${(down * 100).toFixed(1)}%`.padStart(6);
  const paths = `${ordinary.up} vs ${ordinary.down}`.padStart(12);
  return `  ${depth}   ${name.padEnd(10)}  ${dip.padStart(8)}   ${plain.padStart(8)}   ${distance.padStart(8)}   ${downText}   ${paths}`;
}

function factor(value: number | null): string {
  return value == null ? 'n/a' : `${value.toFixed(1)}×`;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
