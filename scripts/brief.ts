import fs from 'fs';
import { applyBrief, buildBriefContext } from '../src/server/brief-apply';

const [command, file] = process.argv.slice(2);

if (command === 'context') {
  console.log(JSON.stringify(buildBriefContext(), null, 2));
} else if (command === 'ingest') {
  if (!file) fail('Usage: npm run brief -- ingest brief/news.json');
  if (!fs.existsSync(file)) fail(`No file at ${file}.`);
  let payload: unknown;
  try {
    payload = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    fail(`Could not parse ${file}.`);
  }
  try {
    const result = applyBrief(payload);
    const briefed = result.briefed.length ? result.briefed.join(', ') : 'none';
    console.log(`Stored ${result.upserted}. Briefed ${briefed}.`);
    if (result.session) console.log(`Session ${result.session}.`);
    if (result.skipped.length) console.log(`Skipped ${result.skipped.join(', ')}.`);
    if (result.upserted === 0 && result.briefed.length === 0 && result.skipped.length > 0) process.exit(1);
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Could not store the brief.');
  }
} else {
  fail(`Usage:
  npm run brief -- context
  npm run brief -- ingest brief/news.json`);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
