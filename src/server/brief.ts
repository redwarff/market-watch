import { z } from 'zod';
import type {
  BriefLink,
  Catalyst,
  CatalystImpact,
  CatalystKind,
  CatalystScenario,
  CatalystStatus,
  CatalystView,
  CompanyDateView,
  SessionRead,
  TickerAgendaItem,
  WatchDate,
} from '@/lib/types';
import { daysUntil } from '@/server/dates';
import { cleanSymbol } from '@/server/schemas';

const AHEAD_DAYS = 120;
const FRESH_DAYS = 2;
const HISTORY_DAYS = 120;
const WATCH_CAP = 4;
const SESSION_AHEAD_DAYS = 7;
const SESSION_FRESH_SESSIONS = 3;

const scenarioSchema = z.object({
  result: z.string().trim().min(1, 'Each result needs a name.').max(160),
  pricing: z.string().trim().min(1, 'Each result needs a pricing note.').max(400),
});

const linkSchema = z
  .object({
    label: z.string().trim().min(1, 'Each link needs a label.').max(40),
    url: z.string().trim().min(1, 'Each link needs a URL.').max(500),
  })
  .superRefine((link, ctx) => {
    if (!isHttpUrl(link.url)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A link must be http or https.', path: ['url'] });
    }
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
    links: z.array(linkSchema).max(6, 'Use at most six links.').optional(),
    match: z.string().trim().max(40).optional(),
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

const globalSchema = z
  .object({
    url: z.string().trim().min(1, 'Each global item needs a source URL.').max(500),
    liveUrl: z.string().trim().max(500).optional(),
    title: z.string().trim().min(1, 'Each global item needs a title.').max(80),
    status: z.enum(['upcoming', 'happened', 'missed']),
    date: z.string().trim(),
    time: z.string().trim().max(40).optional(),
    at: z.string().trim().optional(),
    match: z.string().trim().max(40).optional(),
    source: z.string().trim().min(1, 'Each global item needs a publisher.').max(80),
    fact: z.string().trim().min(1, 'Each global item needs a sourced fact.').max(800),
    impact: z.enum(['high', 'med']),
    symbols: z.array(z.string().trim().min(1).max(15)).max(20).optional(),
    scenarios: z.array(scenarioSchema).max(4, 'Use at most four results.'),
    links: z.array(linkSchema).max(6, 'Use at most six links.').optional(),
  })
  .superRefine((item, ctx) => {
    if (!isHttpUrl(item.url)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Source URL must be http or https.', path: ['url'] });
    }
    if (item.liveUrl && !isHttpUrl(item.liveUrl)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'The live results URL must be http or https.', path: ['liveUrl'] });
    }
    if (item.date && !isDay(item.date)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Date must be YYYY-MM-DD, or empty when there is no date.',
        path: ['date'],
      });
    }
    if (item.at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.at)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Clock time must be HH:MM in Eastern Time, or empty.', path: ['at'] });
    }
    if (item.status === 'upcoming' && item.scenarios.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${item.title} needs two to four possible results.`,
        path: ['scenarios'],
      });
    }
  });

const sessionSchema = z
  .object({
    date: z.string().trim(),
    read: z.string().trim().min(1, 'The session read needs a paragraph.').max(1200),
    paths: z.array(scenarioSchema).min(2, 'The session read needs two to four paths.').max(4),
  })
  .superRefine((item, ctx) => {
    if (!isDay(item.date)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'The session date must be YYYY-MM-DD.', path: ['date'] });
    }
  });

const briefSchema = z.object({
  checked: z.array(z.string().trim().min(1).max(15)).max(100).optional(),
  items: z.array(itemSchema).max(200),
  global: z.array(globalSchema).max(80).optional(),
  session: sessionSchema.nullable().optional(),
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
  links: BriefLink[];
  match: string;
};

export type PreparedGlobal = {
  externalId: string;
  title: string;
  status: CatalystStatus;
  date: string;
  time: string;
  at: string;
  match: string;
  source: string;
  url: string;
  liveUrl: string;
  fact: string;
  impact: CatalystImpact;
  symbols: string[];
  scenarios: CatalystScenario[];
  links: BriefLink[];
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
  global: PreparedGlobal[] | null;
  session: SessionRead | null | undefined;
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
      links: cleanLinks(item.links),
      match: item.match ?? '',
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
    global: payload.global == null ? null : prepareGlobal(payload.global),
    session: payload.session === undefined ? undefined : payload.session,
  };
}

function prepareGlobal(items: NonNullable<BriefPayload['global']>): PreparedGlobal[] {
  const byKey = new Map<string, PreparedGlobal>();
  for (const item of items) {
    const url = canonicalUrl(item.url);
    const date = item.date;
    const match = item.match ?? '';
    const symbols = [...new Set((item.symbols ?? []).map((symbol) => cleanSymbol(symbol)))];
    byKey.set(`${url}\n${date}\n${match}`, {
      externalId: `${url}\n${date}\n${match}`,
      title: item.title,
      status: item.status,
      date,
      time: item.time ?? '',
      at: item.at ?? '',
      match,
      source: item.source,
      url,
      liveUrl: item.liveUrl ? canonicalUrl(item.liveUrl) : '',
      fact: item.fact,
      impact: item.impact,
      symbols,
      scenarios: item.scenarios,
      links: cleanLinks(item.links),
    });
  }
  return [...byKey.values()];
}

/** Attach a global brief to the calendar row it names. The earliest match in the name wins. */
export function pairGlobalBriefs(
  events: { id: string; name: string; day: string }[],
  briefs: { id: string; date: string; match: string }[],
): { eventId: string; briefId: string }[] {
  const takenEvents = new Set<string>();
  const pairs: { eventId: string; briefId: string }[] = [];
  for (const brief of briefs) {
    const token = brief.match.trim().toLowerCase();
    if (!token || !brief.date) continue;
    const hit = events
      .filter((event) => !takenEvents.has(event.id) && event.day === brief.date && event.name.toLowerCase().includes(token))
      .sort((a, b) => a.name.toLowerCase().indexOf(token) - b.name.toLowerCase().indexOf(token) || a.name.length - b.name.length)[0];
    if (!hit) continue;
    takenEvents.add(hit.id);
    pairs.push({ eventId: hit.id, briefId: brief.id });
  }
  return pairs;
}

/** Attach a symbol brief to the earnings or dividend row it names. */
export function pairSymbolBriefs(
  dates: { id: string; date: string; title: string }[],
  briefs: { id: string; date: string; match: string }[],
): { dateId: string; briefId: string }[] {
  const taken = new Set<string>();
  const pairs: { dateId: string; briefId: string }[] = [];
  for (const brief of briefs) {
    const token = brief.match.trim().toLowerCase();
    if (!token || !brief.date) continue;
    const hit = dates
      .filter((date) => !taken.has(date.id) && date.date === brief.date && date.title.toLowerCase().includes(token))
      .sort((a, b) => a.title.toLowerCase().indexOf(token) - b.title.toLowerCase().indexOf(token) || a.title.length - b.title.length)[0];
    if (!hit) continue;
    taken.add(hit.id);
    pairs.push({ dateId: hit.id, briefId: brief.id });
  }
  return pairs;
}

/** One list for the ticker page: dates, with a brief on the row it names, then the other events. */
export function composeTickerAgenda(dates: CompanyDateView[], briefs: CatalystView[]): TickerAgendaItem[] {
  const pairs = pairSymbolBriefs(dates, briefs);
  const used = new Set(pairs.map((pair) => pair.briefId));
  const rows: TickerAgendaItem[] = dates.map((date) => {
    const pair = pairs.find((item) => item.dateId === date.id);
    const brief = pair ? briefs.find((item) => item.id === pair.briefId) : undefined;
    return {
      id: date.id,
      day: date.date,
      title: date.title,
      timing: date.timing,
      detail: date.detail,
      about: brief ? '' : date.about,
      affects: brief ? '' : date.affects,
      report: brief ? null : date.report,
      news: false,
      brief: brief ? agendaBrief(brief) : null,
    };
  });
  for (const brief of briefs) {
    if (used.has(brief.id)) continue;
    rows.push({
      id: brief.id,
      day: brief.date,
      title: brief.title,
      timing: brief.timing,
      detail: '',
      about: '',
      affects: '',
      report: null,
      news: true,
      brief: agendaBrief(brief),
    });
  }
  return rows.sort((a, b) => {
    if (!a.day || !b.day) return a.day ? -1 : b.day ? 1 : a.title.localeCompare(b.title);
    return a.day.localeCompare(b.day) || Number(a.news) - Number(b.news) || a.title.localeCompare(b.title);
  });
}

function agendaBrief(brief: CatalystView): NonNullable<TickerAgendaItem['brief']> {
  return {
    fact: brief.fact,
    scenarios: brief.scenarios,
    source: brief.source,
    url: brief.url,
    links: brief.links,
    impact: brief.impact,
    kind: brief.kind,
    status: brief.status,
  };
}

function cleanLinks(links: { label: string; url: string }[] | undefined): BriefLink[] {
  return (links ?? []).map((link) => ({ label: link.label, url: canonicalUrl(link.url) }));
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

export type SessionCatalyst = CatalystView & { symbol: string };

/** Items that still matter for the session: today, a high-impact date within a week, or a high-impact open story from the last three sessions. */
export function selectSessionCatalysts(items: (Catalyst & { symbol: string })[], today: string): SessionCatalyst[] {
  const fresh = recentSessions(today, SESSION_FRESH_SESSIONS);
  return items
    .filter((item) => sessionItem(item, today, fresh))
    .sort((a, b) => sessionRank(a, today, fresh) - sessionRank(b, today, fresh) || a.symbol.localeCompare(b.symbol) || a.title.localeCompare(b.title))
    .map((item) => ({ ...toView(item, today), symbol: item.symbol }));
}

/** The symbol most likely to move the open: a high-impact item today, then the nearest high-impact date. */
export function selectSessionLead(items: SessionCatalyst[], today: string): SessionCatalyst | null {
  return (
    items.find((item) => item.date === today && item.status === 'upcoming' && item.impact === 'high') ??
    items.find((item) => item.date === today && item.impact === 'high') ??
    items.find((item) => item.status === 'upcoming' && item.impact === 'high') ??
    items[0] ??
    null
  );
}

function sessionItem(item: Catalyst, today: string, fresh: Set<string>): boolean {
  if (!item.date) return false;
  const days = daysUntil(item.date, today);
  if (days === 0) return true;
  if (item.status === 'upcoming' && item.impact === 'high' && days > 0 && days <= SESSION_AHEAD_DAYS) return true;
  const open = item.status === 'happened' || item.status === 'missed';
  return open && item.impact === 'high' && item.scenarios.length > 0 && fresh.has(item.date);
}

function sessionRank(item: Catalyst, today: string, fresh: Set<string>): number {
  const days = daysUntil(item.date, today);
  if (days === 0) return item.status === 'upcoming' ? 0 : 1;
  if (item.status !== 'upcoming' && fresh.has(item.date)) return 2_000 - days;
  return 3_000 + days;
}

function recentSessions(today: string, count: number): Set<string> {
  const days = new Set<string>();
  let cursor = today;
  let guard = 0;
  while (days.size < count && guard < 21) {
    if (isWeekday(cursor)) days.add(cursor);
    cursor = shiftDay(cursor, -1);
    guard += 1;
  }
  return days;
}

function isWeekday(day: string): boolean {
  const date = new Date(`${day}T12:00:00Z`);
  const dow = date.getUTCDay();
  return dow !== 0 && dow !== 6;
}

function shiftDay(day: string, delta: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Upcoming brief items, plus reports from the last two days, for the watch-list dates. */
export function selectWatchCatalysts(items: Catalyst[], today: string): WatchDate[] {
  return items
    .map((item) => ({ item, days: item.date ? daysUntil(item.date, today) : null }))
    .filter(({ item, days }) => {
      if (item.match && days != null && days >= 0 && days <= 21) return false;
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
    links: item.links,
    match: item.match,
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
