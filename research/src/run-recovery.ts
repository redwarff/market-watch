import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSpySnapshot } from './dataset.ts';
import { renderRecovery } from './recovery-report.ts';
import { runRecoveryStudy } from './recovery.ts';
import { openLedger, saveRecovery } from './store.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

async function main(): Promise<void> {
  const snapshot = await loadSpySnapshot(dataDir, process.argv.includes('--refresh'));
  const study = runRecoveryStudy(snapshot.bars);
  const searchId = randomUUID();
  const createdAt = new Date().toISOString();
  mkdirSync(dataDir, { recursive: true });
  const db = openLedger(path.join(dataDir, 'ledger.sqlite'));
  try {
    saveRecovery(db, searchId, snapshot, study, createdAt);
  } finally {
    db.close();
  }
  const report = renderRecovery(snapshot, study, searchId);
  writeFileSync(path.join(dataDir, 'recovery-report.txt'), report);
  console.log(report);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
