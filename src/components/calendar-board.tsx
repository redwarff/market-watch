'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatDay, formatEtClock } from '@/lib/format';
import type { GlobalBrief, MacroEvent, MacroImpact } from '@/lib/types';
import { formatPrint } from '@/server/macro';
import { ReportNoteView } from './report-note';

type Payload = {
  events: MacroEvent[];
  today: string;
  updatedAt: number | null;
  attribution: string;
  error: string | null;
  changed: boolean;
};

type Filter = 'high' | 'notable' | 'all';

const IMPACT: Record<MacroImpact, string> = { high: 'High', med: 'Medium', low: 'Low' };

export function CalendarBoard() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fetching, setFetching] = useState(false);
  const [filter, setFilter] = useState<Filter>('notable');
  const [open, setOpen] = useState<string | null>(null);

  async function fetchPrints() {
    setFetching(true);
    setNotice('');
    setError('');
    try {
      const body = await api<Payload>('/api/calendar', { method: 'POST' });
      setPayload(body);
      setNotice(
        body.error ? '' : body.changed ? 'Prints updated. Open a row for the summary.' : 'The feed has no new print yet.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch the latest prints.');
    } finally {
      setFetching(false);
    }
  }

  useEffect(() => {
    let stop = false;
    api<Payload>('/api/calendar')
      .then((body) => {
        if (!stop) setPayload(body);
      })
      .catch((err) => {
        if (!stop) setError(err instanceof Error ? err.message : 'Could not load the calendar.');
      });
    return () => {
      stop = true;
    };
  }, []);

  const events = useMemo(() => {
    const rows = payload?.events ?? [];
    if (filter === 'high') return rows.filter((event) => event.importance === 'high');
    if (filter === 'notable') return rows.filter((event) => event.importance !== 'low');
    return rows;
  }, [payload, filter]);

  const next = (payload?.events ?? []).find((event) => event.importance === 'high' && event.scheduledAt > Date.now());
  const groups = groupByDay(events, payload?.today ?? '');

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Calendar</h1>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>
            US releases and the global brief. Today is open. Earlier days are tucked away. A row with a brief uses
            that note instead of the general description, and links the page where the number prints.
          </p>
        </div>
      </div>

      <div className="range" style={{ marginBottom: '0.9rem' }}>
        {(
          [
            ['high', 'High'],
            ['notable', 'High and medium'],
            ['all', 'All'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className="btn" type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
        <button className="btn" type="button" disabled={!payload || fetching} onClick={() => void fetchPrints()}>
          {fetching ? 'Fetching…' : 'Fetch latest prints'}
        </button>
      </div>
      {notice ? <p className="muted">{notice}</p> : null}

      {error ? <p className="error">{error}</p> : null}
      {payload?.error && payload.events.length > 0 ? <div className="banner">{payload.error}</div> : null}
      {!payload && !error ? <p className="muted">Loading the calendar…</p> : null}

      {next ? (
        <div className="banner">
          Next high-impact release: {next.name}
          {next.period ? ` · ${next.period}` : ''} · {formatDay(next.scheduledAt).replace(/^Today · /, '')}{' '}
          {new Date(next.scheduledAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ({formatEtClock(next.scheduledAt)})
        </div>
      ) : null}

      {payload && events.length === 0 ? (
        <div className="panel empty">
          <h2>Nothing in this filter</h2>
          <p>Try All to include lower-impact releases such as Treasury auctions.</p>
        </div>
      ) : null}

      {groups.map((group) => {
        const body = (
          <div className="panel panel-pad" style={{ paddingTop: 0, paddingBottom: 0 }}>
            {group.events.map((event) => (
              <EventRow key={event.id} event={event} open={open === event.id} onToggle={() => setOpen(open === event.id ? null : event.id)} />
            ))}
          </div>
        );
        if (group.when === 'past') {
          return (
            <details key={group.key} className="day-past">
              <summary className="day-label">{group.label}</summary>
              {body}
            </details>
          );
        }
        return (
          <section key={group.key} className={group.when === 'today' ? 'day-today' : 'day-next'}>
            <h2 className="day-label">{group.label}</h2>
            {body}
          </section>
        );
      })}

      {payload ? (
        <p className="muted credit">
          <a href="https://xoomar.com/markets/api/calendar" target="_blank" rel="noreferrer">
            Data: XOOMAR
          </a>
          {payload.attribution.replace(/^Data: XOOMAR\.?\s*/, '')
            ? `. ${payload.attribution.replace(/^Data: XOOMAR\.?\s*/, '')}`
            : ''}{' '}
          Consensus forecasts are not included. A row without a brief keeps the general note. A brief replaces that
          note with the sourced fact and the ways the result can move markets.
        </p>
      ) : null}
    </>
  );
}

function EventRow({ event, open, onToggle }: { event: MacroEvent; open: boolean; onToggle: () => void }) {
  const upcoming = event.scheduledAt > Date.now();
  const brief = event.brief;
  return (
    <article className="event">
      <button className="event-row" type="button" aria-expanded={open} onClick={onToggle}>
        <div className="event-main">
          <div className="num">
            {brief?.time || new Date(event.scheduledAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            <div className="muted">{event.news ? 'Eastern' : formatEtClock(event.scheduledAt)}</div>
          </div>
          <div>
            <div>
              {event.name} <span className={`tag impact-${event.importance}`}>{IMPACT[event.importance]}</span>
              {brief ? <span className="tag">Brief</span> : null}
            </div>
            <div className="muted">
              {event.news ? 'Global' : event.topic ? `${event.topic} · ` : ''}
              {event.news ? '' : event.period || 'US'}
              {brief?.symbols.length ? ` · ${brief.symbols.join(', ')}` : ''}
              {upcoming ? ' · Upcoming' : ''}
            </div>
          </div>
          {event.news ? null : (
            <div className="event-figures num">
              <div>Prev {formatPrint(event.previous, event.unit)}</div>
              <div>Actual {formatPrint(event.actual, event.unit)}</div>
            </div>
          )}
        </div>
      </button>
      {open ? <EventNote event={event} upcoming={upcoming} brief={brief} /> : null}
    </article>
  );
}

function EventNote({ event, upcoming, brief }: { event: MacroEvent; upcoming: boolean; brief: GlobalBrief | null }) {
  return (
    <div className="event-explain">
      {brief ? (
        <>
          <p>{brief.fact}</p>
          {brief.scenarios.length > 0 ? (
            <>
              <span className="kicker note-label">What the results might do to the market</span>
              <ul className="scenario-list">
                {brief.scenarios.map((scenario, index) => (
                  <li key={`${scenario.result}-${index}`}>
                    <strong>{endSentence(scenario.result)}</strong> {scenario.pricing}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p>
            <a href={brief.url} target="_blank" rel="noreferrer">
              {brief.source}
            </a>
            {brief.liveUrl ? (
              <>
                {' · '}
                <a href={brief.liveUrl} target="_blank" rel="noreferrer">
                  Live results
                </a>
              </>
            ) : null}
          </p>
        </>
      ) : event.report ? (
        <ReportNoteView note={event.report} />
      ) : (
        <>
          {upcoming ? null : (
            <p className="muted">
              The release time has passed. This feed has the schedule, not the text of the report, so the note stays the
              general one.
            </p>
          )}
          <p>{event.about}</p>
          <p>{event.affects}</p>
        </>
      )}
      {!brief && event.url ? (
        <p>
          <a href={event.url} target="_blank" rel="noreferrer">
            Release page
          </a>
        </p>
      ) : null}
    </div>
  );
}

function groupByDay(events: MacroEvent[], today: string): { key: string; label: string; when: 'past' | 'today' | 'next'; events: MacroEvent[] }[] {
  const groups: { key: string; label: string; when: 'past' | 'today' | 'next'; events: MacroEvent[] }[] = [];
  for (const event of events) {
    const key = event.day || new Date(event.scheduledAt).toLocaleDateString('en-CA');
    const current = groups.find((group) => group.key === key);
    if (current) current.events.push(event);
    else groups.push({ key, label: dayLabel(key, today), when: whenOf(key, today), events: [event] });
  }
  return groups;
}

function whenOf(day: string, today: string): 'past' | 'today' | 'next' {
  if (!today || day === today) return day === today ? 'today' : 'next';
  return day < today ? 'past' : 'next';
}

function dayLabel(day: string, today: string): string {
  const pretty = new Date(`${day}T12:00:00Z`).toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  if (day === today) return `Today · ${pretty}`;
  return pretty;
}

function endSentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

