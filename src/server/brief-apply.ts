import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { repo } from '@/db';
import type { CatalystWrite, GlobalBriefWrite, SessionRead } from '@/lib/types';
import { parseBrief, prepareBrief } from '@/server/brief';
import { etDayKey } from '@/server/time';

const BRIEF_SYNC_KEY = 'brief.sync';
const BRIEF_SESSION_KEY = 'brief.session';

/** Load brief/news.json when its contents changed. A repeat start with the same file does nothing. */
export function syncBriefFile(root = process.cwd()) {
  const file = path.join(root, 'brief', 'news.json');
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file);
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  if (repo.getSetting(BRIEF_SYNC_KEY) === hash) return;
  const result = applyBrief(JSON.parse(raw.toString('utf8')) as unknown);
  if (result.skipped.length > 0) {
    console.log(`[brief] skipped ${result.skipped.join(', ')}; will try again on the next start.`);
  } else {
    repo.setSettings({ [BRIEF_SYNC_KEY]: hash });
  }
  const global = result.global == null ? '' : `, ${result.global} global`;
  console.log(`[brief] stored ${result.upserted} from brief/news.json${global}`);
}

export type ApplyResult = {
  upserted: number;
  briefed: string[];
  skipped: string[];
  global: number | null;
  session: string | null | undefined;
};

export function applyBrief(payload: unknown, now = Date.now()): ApplyResult {
  const parsed = parseBrief(payload);
  const tickers = repo.listTickers();
  const ids = new Map(tickers.map((ticker) => [ticker.symbol.toUpperCase(), ticker.id]));
  const prepared = prepareBrief(parsed, ids.keys());
  const items: CatalystWrite[] = prepared.items.map((item) => ({
    tickerId: ids.get(item.symbol) as string,
    externalId: item.externalId,
    title: item.title,
    kind: item.kind,
    status: item.status,
    date: item.date,
    source: item.source,
    url: item.url,
    fact: item.fact,
    impact: item.impact,
    scenarios: item.scenarios,
    links: item.links,
    match: item.match,
  }));
  repo.saveBrief(
    items,
    prepared.briefed.map((symbol) => ids.get(symbol) as string),
    now,
  );
  if (prepared.session !== undefined) {
    repo.setSettings({ [BRIEF_SESSION_KEY]: prepared.session ? JSON.stringify(prepared.session) : '' });
  }
  if (prepared.global) {
    const globalItems: (GlobalBriefWrite & { externalId: string })[] = prepared.global.map((item) => ({
      externalId: item.externalId,
      title: item.title,
      status: item.status,
      date: item.date,
      time: item.time,
      at: item.at,
      match: item.match,
      source: item.source,
      url: item.url,
      liveUrl: item.liveUrl,
      fact: item.fact,
      impact: item.impact,
      symbols: item.symbols,
      scenarios: item.scenarios,
      links: item.links,
    }));
    repo.replaceGlobalBriefs(globalItems, now);
  }
  const skipped = prepared.skipped.length ? ` Skipped ${prepared.skipped.join(', ')}.` : '';
  const globalNote = prepared.global ? ` Global ${prepared.global.length}.` : '';
  repo.setCache('brief', {
    ok: prepared.skipped.length === 0,
    detail: `Checked ${prepared.briefed.length}, stored ${items.length}.${globalNote}${skipped}`.trim(),
    updatedAt: now,
  });
  return {
    upserted: items.length,
    briefed: prepared.briefed,
    skipped: prepared.skipped,
    global: prepared.global ? prepared.global.length : null,
    session: prepared.session === undefined ? undefined : prepared.session?.date ?? null,
  };
}

export function readStoredSession(): SessionRead | null {
  const raw = repo.getSetting(BRIEF_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = parseBrief({ items: [], session: JSON.parse(raw) as unknown });
    return parsed.session ?? null;
  } catch {
    return null;
  }
}

export function buildBriefContext() {
  const catalysts = repo.listCatalysts();
  const briefs = new Map(repo.listBriefTimes().map((row) => [row.tickerId, row.briefedAt]));
  const dates = repo.listCompanyDates();
  return {
    today: etDayKey(),
    session: readStoredSession(),
    symbols: repo.listTickers().map((ticker) => ({
      symbol: ticker.symbol,
      name: ticker.name,
      briefedAt: briefs.get(ticker.id) ?? null,
      dates: dates
        .filter((date) => date.tickerId === ticker.id)
        .map((date) => ({ kind: date.kind, date: date.date, detail: date.detail })),
      catalysts: catalysts
        .filter((item) => item.tickerId === ticker.id)
        .map((item) => ({
          title: item.title,
          status: item.status,
          date: item.date,
          url: item.url,
          impact: item.impact,
          fact: item.fact,
          scenarios: item.scenarios,
        })),
    })),
    global: repo.listGlobalBriefs().map((item) => ({
      title: item.title,
      status: item.status,
      date: item.date,
      url: item.url,
      liveUrl: item.liveUrl,
      match: item.match,
      impact: item.impact,
      fact: item.fact,
      symbols: item.symbols,
      scenarios: item.scenarios,
    })),
  };
}
