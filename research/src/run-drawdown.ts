import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDrawdown } from './barrier-report.ts';
import { runDrawdownStudy } from './barrier.ts';
import { loadSpySnapshot } from './dataset.ts';
import { openLedger, saveDrawdown } from './store.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

async function main(): Promise<void> {
  const snapshot = await loadSpySnapshot(dataDir, process.argv.includes('--refresh'));
  const study = runDrawdownStudy(snapshot.bars);
  const searchId = randomUUID();
  const createdAt = new Date().toISOString();
  const ledgerFile = path.join(dataDir, 'ledger.sqlite');
  const db = openLedger(ledgerFile);
  try {
    saveDrawdown(db, searchId, snapshot, study, createdAt);
  } finally {
    db.close();
  }
  const report = renderDrawdown(snapshot, study, searchId);
  writeFileSync(path.join(dataDir, 'drawdown-report.txt'), report);
  console.log(report);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
