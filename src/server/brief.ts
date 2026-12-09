import { z } from 'zod';
import type {
  Catalyst,
  CatalystImpact,
  CatalystKind,
  CatalystScenario,
  CatalystStatus,
  CatalystView,
  WatchDate,
} from '@/lib/types';
import { daysUntil } from '@/server/dates';
import { cleanSymbol } from '@/server/schemas';

const AHEAD_DAYS = 120;
const FRESH_DAYS = 2;
const HISTORY_DAYS = 120;
const WATCH_CAP = 4;

const scenarioSchema = z.object({
  result: z.string().trim().min(1, 'Each result needs a name.').max(160),
  pricing: z.string().trim().min(1, 'Each result needs a pricing note.').max(400),
});

const itemSchema = z
  .object({
    symbol: z.string().trim().min(1, 'Each item needs a symbol.').max(15),
    url: z.string().trim().min(1, 'Each item needs a source URL.').max(500),
    title: z.string().trim().min(1, 'Each item needs a short title.').max(60),
    kind: z.enum(['filing', 'legal', 'regulatory', 'product', 'customer', 'guidance', 'other']),
    status: z.enum(['upcoming', 'happened', 'missed']),
    date: z.string().trim(),
    source: z.string().trim().min(1, 'Each item needs a publisher.').max(80),
    fact: z.string().trim().min(1, 'Each item needs a sourced fact.').max(600),
    impact: z.enum(['high', 'med']),
    scenarios: z.array(scenarioSchema).max(4, 'Use at most four results.'),
  })
  .superRefine((item, ctx) => {
    if (!isHttpUrl(item.url)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Source URL must be http or https.', path: ['url'] });
    }
    if (item.date && !isDay(item.date)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Date must be YYYY-MM-DD, or empty when there is no date.',
        path: ['date'],
      });
    }
    if (item.status === 'upcoming' && item.scenarios.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${item.title} needs two to four possible results.`,
        path: ['scenarios'],
      });
    }
  });

const briefSchema = z.object({
  checked: z.array(z.string().trim().min(1).max(15)).max(100).optional(),
  items: z.array(itemSchema).max(200),
});

export type BriefPayload = z.infer<typeof briefSchema>;

export type PreparedCatalyst = {
  symbol: string;
  externalId: string;
  title: string;
  kind: CatalystKind;
  status: CatalystStatus;
  date: string;
  source: string;
  url: string;
  fact: string;
  impact: CatalystImpact;
  scenarios: CatalystScenario[];
};

const TRACKING = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$)/i;

export function parseBrief(payload: unknown): BriefPayload {
  const parsed = briefSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')} — ` : '';
    throw new Error(`${where}${issue?.message || 'Invalid brief.'}`);
  }
  return parsed.data;
}

/** Stable identity for an article so a later brief updates the same row. */
export function canonicalUrl(input: string): string {
  const url = new URL(input);
  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  const kept = [...url.searchParams.entries()].filter(([key]) => !TRACKING.test(key));
  kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  url.search = '';
  for (const [key, value] of kept) url.searchParams.append(key, value);
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1);
  return url.toString();
}

export function prepareBrief(payload: BriefPayload, knownSymbols: Iterable<string>): {
  items: PreparedCatalyst[];
  briefed: string[];
  skipped: string[];
} {
  const known = new Set([...knownSymbols].map((symbol) => cleanSymbol(symbol)));
  const skipped = new Set<string>();
  const byKey = new Map<string, PreparedCatalyst>();
  for (const item of payload.items) {
    const symbol = cleanSymbol(item.symbol);
    if (!known.has(symbol)) {
      skipped.add(symbol);
      continue;
    }
    const externalId = canonicalUrl(item.url);
    byKey.set(`${symbol}\n${externalId}`, {
      symbol,
      externalId,
      title: item.title,
      kind: item.kind,
      status: item.status,
      date: item.date,
      source: item.source,
      url: externalId,
      fact: item.fact,
      impact: item.impact,
      scenarios: item.scenarios,
    });
  }
  const briefed = new Set<string>();
  for (const symbol of payload.checked ?? []) {
    const clean = cleanSymbol(symbol);
    if (known.has(clean)) briefed.add(clean);
    else skipped.add(clean);
  }
  for (const item of byKey.values()) briefed.add(item.symbol);
  return {
    items: [...byKey.values()],
    briefed: [...briefed].sort(),
    skipped: [...skipped].sort(),
  };
}

/** Upcoming events, plus happened or missed items from the last 120 days. */
export function selectTickerCatalysts(items: Catalyst[], today: string): CatalystView[] {
  return items
    .filter((item) => {
      if (item.status === 'upcoming' || !item.date) return true;
      return daysUntil(item.date, today) >= -HISTORY_DAYS;
    })
    .sort((a, b) => compareCatalysts(a, b, today))
    .slice(0, 30)
    .map((item) => toView(item, today));
}

/** Upcoming brief items, plus reports from the last two days, for the watch-list dates. */
export function selectWatchCatalysts(items: Catalyst[], today: string): WatchDate[] {
  return items
    .map((item) => ({ item, days: item.date ? daysUntil(item.date, today) : null }))
    .filter(({ item, days }) => {
      if (item.status === 'upcoming') return days == null || (days >= 0 && days <= AHEAD_DAYS);
      return days != null && days >= -FRESH_DAYS && days <= 0;
    })
    .sort((a, b) => {
      if (a.item.status !== b.item.status) return a.item.status === 'upcoming' ? -1 : 1;
      return (a.days ?? 50_000) - (b.days ?? 50_000) || a.item.title.localeCompare(b.item.title);
    })
    .slice(0, WATCH_CAP)
    .map(({ item, days }) => ({
      id: item.id,
      text: chipText(item, days),
      urgent: item.impact === 'high' && (days == null || days <= 1),
    }));
}

function compareCatalysts(a: Catalyst, b: Catalyst, today: string): number {
  const rankA = rankOf(a, today);
  const rankB = rankOf(b, today);
  if (rankA !== rankB) return rankA - rankB;
  return a.title.localeCompare(b.title);
}

function rankOf(item: Catalyst, today: string): number {
  const days = item.date ? daysUntil(item.date, today) : 9_000;
  if (item.status === 'upcoming') return days >= 0 ? days : 5_000 + Math.abs(days);
  const age = days === 9_000 ? 9_000 : Math.abs(Math.min(days, 0));
  return 10_000 + age;
}

function toView(item: Catalyst, today: string): CatalystView {
  return {
    id: item.id,
    title: item.title,
    kind: item.kind,
    status: item.status,
    date: item.date,
    source: item.source,
    url: item.url,
    fact: item.fact,
    impact: item.impact,
    scenarios: item.scenarios,
    timing: item.date ? timingOf(item, today) : '',
  };
}

function timingOf(item: Catalyst, today: string): string {
  const days = daysUntil(item.date, today);
  if (days === 0) return 'Today';
  if (item.status === 'upcoming' && days === 1) return 'Tomorrow';
  if (item.status === 'upcoming' && days > 1) return `In ${days} days`;
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${Math.abs(days)} days ago`;
  return '';
}

function chipText(item: Catalyst, days: number | null): string {
  if (days == null) return item.title;
  if (days === 0) return `${item.title} today`;
  if (days === 1 && item.status === 'upcoming') return `${item.title} tomorrow`;
  if (days < 0) return item.title;
  return `${item.title} ${shortDate(item.date)}`;
}

function shortDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
