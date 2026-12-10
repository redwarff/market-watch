import { repo } from '@/db';
import type { GlobalBrief, MacroEvent, MacroRelease } from '@/lib/types';
import { fetchMacroCalendar } from '@/providers/calendar';
import { pairGlobalBriefs } from '@/server/brief';
import { explainRelease, releaseTopic } from '@/server/macro';
import { summarizeRelease } from '@/server/reports';
import { etDayKey } from '@/server/time';

const FRESH_MS = 6 * 60 * 60 * 1000;
const ETAG_KEY = 'calendarEtag';
const CREDIT_KEY = 'calendarCredit';

export type CalendarView = {
  events: MacroEvent[];
  today: string;
  updatedAt: number | null;
  attribution: string;
  error: string | null;
  changed: boolean;
};

const globalRefresh = globalThis as unknown as { macroRefresh?: Promise<boolean> };

function track(job: Promise<boolean>): Promise<boolean> {
  const current = job.finally(() => {
    if (globalRefresh.macroRefresh === current) globalRefresh.macroRefresh = undefined;
  });
  globalRefresh.macroRefresh = current;
  return current;
}

/** Refresh the stored US release schedule when the copy is older than six hours. */
export function ensureCalendar(): Promise<boolean> {
  if (globalRefresh.macroRefresh) return globalRefresh.macroRefresh;
  return track(refresh(false));
}

/** Pull the feed now. An unchanged reply leaves the six-hour timer alone, so an early check does not hide the print. */
export function refreshCalendarNow(): Promise<boolean> {
  const pending = globalRefresh.macroRefresh ?? Promise.resolve(true);
  return track(pending.then(() => refresh(true)));
}

async function refresh(force: boolean): Promise<boolean> {
  const cached = repo.listCaches().find((row) => row.key === 'macro.calendar');
  const fresh = cached?.ok && cached.updatedAt != null && Date.now() - cached.updatedAt < FRESH_MS && repo.listMacroEvents().length > 0;
  if (!force && fresh) return true;
  try {
    const result = await fetchMacroCalendar(repo.getSetting(ETAG_KEY));
    const now = Date.now();
    if (!result.notModified) {
      repo.replaceMacroEvents(result.releases);
      repo.setSettings({
        [ETAG_KEY]: result.etag || '',
        [CREDIT_KEY]: result.attribution,
      });
      repo.setCache('macro.calendar', {
        ok: true,
        detail: `${result.releases.length} releases`,
        updatedAt: now,
      });
      return true;
    }
    if (!force) {
      repo.setCache('macro.calendar', {
        ok: true,
        detail: cached?.detail || 'Unchanged',
        updatedAt: now,
      });
    }
    return true;
  } catch (error) {
    const message = calendarError(error);
    repo.setCache('macro.calendar', { ok: false, detail: message, updatedAt: Date.now() });
    console.error('[calendar]', message);
    return false;
  }
}

function calendarError(error: unknown): string {
  if (!(error instanceof Error)) return 'Calendar request failed.';
  const cause = error.cause instanceof Error ? error.cause.message : '';
  return cause ? `${error.message}: ${cause}` : error.message;
}

function present(changed: boolean): CalendarView {
  const cached = repo.listCaches().find((row) => row.key === 'macro.calendar');
  const today = etDayKey();
  return {
    events: composeCalendar(repo.listMacroEvents(), repo.listGlobalBriefs(), today),
    today,
    updatedAt: cached?.updatedAt ?? null,
    attribution: repo.getSetting(CREDIT_KEY) || 'Data: XOOMAR',
    error: cached && !cached.ok ? cached.detail : null,
    changed,
  };
}

export function composeCalendar(releases: MacroRelease[], briefs: GlobalBrief[], today: string): MacroEvent[] {
  const rows = releases.map((event) => ({
    ...event,
    ...explainRelease(event.name),
    topic: releaseTopic(event.name),
    report: summarizeRelease(event),
    brief: null as GlobalBrief | null,
    day: etDayKey(new Date(event.scheduledAt)),
    news: false,
  }));
  const pairs = pairGlobalBriefs(rows, briefs);
  const used = new Set<string>();
  for (const pair of pairs) {
    const row = rows.find((event) => event.id === pair.eventId);
    const brief = briefs.find((item) => item.id === pair.briefId);
    if (!row || !brief) continue;
    row.brief = brief;
    row.report = null;
    used.add(brief.id);
  }
  const extras = briefs
    .filter((brief) => !used.has(brief.id))
    .map((brief) => newsRow(brief, today));
  return [...rows, ...extras].sort((a, b) => a.scheduledAt - b.scheduledAt || a.name.localeCompare(b.name));
}

function newsRow(brief: GlobalBrief, today: string): MacroEvent {
  const day = brief.date || today;
  return {
    id: `brief:${brief.id}`,
    name: brief.title,
    importance: brief.impact === 'high' ? 'high' : 'med',
    scheduledAt: easternStamp(day, brief.at || '09:00'),
    period: '',
    previous: null,
    actual: null,
    unit: '',
    url: brief.url,
    about: '',
    affects: '',
    topic: 'Markets',
    report: null,
    brief,
    day,
    news: true,
  };
}

/** Clock time on an Eastern calendar day, as milliseconds. */
function easternStamp(day: string, at: string): number {
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = at.split(':').map(Number);
  const utc = Date.UTC(year, month - 1, date, hour || 0, minute || 0);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utc));
  const bag: Record<string, string> = {};
  for (const part of parts) bag[part.type] = part.value;
  const shown = Date.UTC(Number(bag.year), Number(bag.month) - 1, Number(bag.day), Number(bag.hour) % 24, Number(bag.minute));
  return utc - (shown - utc);
}

export async function calendarView(): Promise<CalendarView> {
  await ensureCalendar();
  return present(false);
}

export async function calendarRefresh(): Promise<CalendarView> {
  const before = repo.listMacroEvents().map((event) => `${event.id}:${event.actual ?? ''}:${event.previous ?? ''}`);
  await refreshCalendarNow();
  const after = repo.listMacroEvents().map((event) => `${event.id}:${event.actual ?? ''}:${event.previous ?? ''}`);
  const changed = before.length !== after.length || before.some((row, index) => row !== after[index]);
  return present(changed);
}
