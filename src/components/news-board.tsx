'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { changeOf, formatEtClock, formatPct, formatPrice, tone } from '@/lib/format';
import type { CatalystKind, CatalystStatus, GlobalBrief, MacroEvent, MacroImpact } from '@/lib/types';
import type { NewsSheet } from '@/server/news';
import { formatPrint } from '@/server/macro';
import { BriefLinks } from './brief-links';
import { ReportNoteView } from './report-note';
import { useStream, type StreamEvent } from './use-stream';

const IMPACT: Record<MacroImpact, string> = { high: 'High', med: 'Medium', low: 'Low' };
const KIND: Record<CatalystKind, string> = {
  filing: 'Filing',
  legal: 'Legal',
  regulatory: 'Regulatory',
  product: 'Product',
  customer: 'Customer',
  guidance: 'Guidance',
  other: 'Other',
};
const STATUS: Record<CatalystStatus, string> = {
  upcoming: 'Upcoming',
  happened: 'Happened',
  missed: 'Missed',
};

export function NewsBoard() {
  const [sheet, setSheet] = useState<NewsSheet | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string[] | null>(null);

  useEffect(() => {
    let stop = false;
    api<NewsSheet>('/api/news')
      .then((body) => {
        if (!stop) setSheet(body);
      })
      .catch((err) => {
        if (!stop) setError(err instanceof Error ? err.message : 'Could not load the news.');
      });
    return () => {
      stop = true;
    };
  }, []);

  useStream((event: StreamEvent) => {
    if (event.type !== 'price') return;
    setSheet((current) => {
      if (!current) return current;
      return {
        ...current,
        symbols: current.symbols.map((row) =>
          row.symbol === event.symbol ? { ...row, price: event.price, prevClose: event.prevClose } : row,
        ),
      };
    });
  });

  const opened = open ?? defaultOpen(sheet);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>News</h1>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>
            Today’s high-impact releases, the watch-list items that still matter, and a read of how the session can
            play out.
          </p>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}
      {!sheet && !error ? <p className="muted">Loading the session sheet…</p> : null}

      {sheet ? (
        <>
          <SessionRead sheet={sheet} />
          <MacroDay
            ahead={sheet.ahead}
            printed={sheet.printed}
            later={sheet.later}
            open={opened}
            onToggle={(id) => setOpen(toggle(opened, id))}
          />
          <WatchNews symbols={sheet.symbols} open={opened} onToggle={(id) => setOpen(toggle(opened, id))} />
        </>
      ) : null}
    </>
  );
}

function SessionRead({ sheet }: { sheet: NewsSheet }) {
  const session = sheet.session;
  return (
    <section className="panel panel-pad" style={{ marginBottom: '0.9rem' }}>
      <h2 className="kicker">Session</h2>
      {session && !session.current ? (
        <div className="banner">This read is from {session.date}. It is an earlier session.</div>
      ) : null}
      {session ? (
        <>
          <p>{session.read}</p>
          <span className="kicker note-label">How it can play out</span>
          <ul className="scenario-list">
            {session.paths.map((path, index) => (
              <li key={`${path.result}-${index}`}>
                <strong>{endSentence(path.result)}</strong> {path.pricing}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">No session read yet. The next news brief writes one.</p>
      )}
      <p className="muted" style={{ marginBottom: 0 }}>
        {focusLine(sheet)}
      </p>
    </section>
  );
}

function focusLine(sheet: NewsSheet): string {
  const next = sheet.focus.next
    ? `Next up: ${sheet.focus.next.name} at ${new Date(sheet.focus.next.scheduledAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} (${formatEtClock(sheet.focus.next.scheduledAt)}).`
    : 'Nothing high-impact is left on today’s calendar.';
  const lead = sheet.focus.lead
    ? `${sheet.focus.lead.symbol} is the name into the open: ${sheet.focus.lead.title}.`
    : '';
  return `${next} ${lead}`.trim();
}

function MacroDay({
  ahead,
  printed,
  later,
  open,
  onToggle,
}: {
  ahead: MacroEvent[];
  printed: MacroEvent[];
  later: MacroEvent | null;
  open: string[];
  onToggle: (id: string) => void;
}) {
  if (later) {
    return (
      <section className="day-next" style={{ marginBottom: '0.9rem' }}>
        <h2 className="day-label">Next high-impact release</h2>
        <div className="panel panel-pad" style={{ paddingTop: 0, paddingBottom: 0 }}>
          <EventRow event={later} open={open.includes(later.id)} onToggle={() => onToggle(later.id)} />
        </div>
      </section>
    );
  }
  return (
    <>
      <EventGroup title="Still ahead" events={ahead} open={open} onToggle={onToggle} empty="Nothing high-impact is left today." />
      <EventGroup title="Already printed" events={printed} open={open} onToggle={onToggle} empty="" />
    </>
  );
}

function EventGroup({
  title,
  events,
  open,
  onToggle,
  empty,
}: {
  title: string;
  events: MacroEvent[];
  open: string[];
  onToggle: (id: string) => void;
  empty: string;
}) {
  if (events.length === 0 && !empty) return null;
  return (
    <section className="day-today" style={{ marginBottom: '0.9rem' }}>
      <h2 className="day-label">{title}</h2>
      {events.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <div className="panel panel-pad" style={{ paddingTop: 0, paddingBottom: 0 }}>
          {events.map((event) => (
            <EventRow key={event.id} event={event} open={open.includes(event.id)} onToggle={() => onToggle(event.id)} />
          ))}
        </div>
      )}
    </section>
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
            {new Date(event.scheduledAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            <div className="muted">{formatEtClock(event.scheduledAt)}</div>
          </div>
          <div>
            <div>
              {event.name} <span className={`tag impact-${event.importance}`}>{IMPACT[event.importance]}</span>
              {brief ? <span className="tag">Brief</span> : null}
            </div>
            <div className="muted">
              {event.news ? 'Global' : event.period || 'US'}
              {brief?.symbols.length ? ` · ${brief.symbols.join(', ')}` : ''}
              {upcoming ? ' · Upcoming' : ' · Printed'}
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
          <BriefLinks source={brief.source} url={brief.url} liveUrl={brief.liveUrl} links={brief.links} />
        </>
      ) : event.report ? (
        <ReportNoteView note={event.report} />
      ) : (
        <>
          {upcoming ? null : (
            <p className="muted">The release time has passed. The note stays the general one until a brief is attached.</p>
          )}
          <p>{event.about}</p>
          <p>{event.affects}</p>
        </>
      )}
    </div>
  );
}

function WatchNews({
  symbols,
  open,
  onToggle,
}: {
  symbols: NewsSheet['symbols'];
  open: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <section style={{ marginBottom: '0.9rem' }}>
      <h2 className="day-label">Watch list</h2>
      {symbols.length === 0 ? <p className="muted">Nothing on the watch list meets today’s bar.</p> : null}
      {symbols.map((row) => {
        const move = changeOf(row.price, row.prevClose);
        return (
          <section key={row.symbol} className="panel panel-pad" style={{ marginBottom: '0.7rem' }}>
            <div className="row-between">
              <div>
                <Link href={`/ticker/${encodeURIComponent(row.symbol)}`}>
                  <strong>{row.symbol}</strong>
                </Link>
                <span className="muted"> {row.name}</span>
              </div>
              <div className={`num ${tone(move.pct)}`}>
                {formatPrice(row.price)} {formatPct(move.pct)}
              </div>
            </div>
            <div className="date-list">
              {row.items.map((item) => (
                <article key={item.id}>
                  <button className="event-row" type="button" aria-expanded={open.includes(item.id)} onClick={() => onToggle(item.id)}>
                    <div className="row-between">
                      <strong>{item.title}</strong>
                      <span className="tag">{item.impact === 'high' ? 'High' : 'Medium'}</span>
                    </div>
                    <div className="muted">
                      {KIND[item.kind]} · {STATUS[item.status]}
                      {item.timing ? ` · ${item.timing}` : ''}
                    </div>
                  </button>
                  {open.includes(item.id) ? (
                    <div className="event-explain">
                      <p>{item.fact}</p>
                      {item.scenarios.length > 0 ? (
                        <>
                          <span className="kicker note-label">What the results might do to the price</span>
                          <ul className="scenario-list">
                            {item.scenarios.map((scenario, index) => (
                              <li key={`${scenario.result}-${index}`}>
                                <strong>{endSentence(scenario.result)}</strong> {scenario.pricing}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      <BriefLinks source={item.source} url={item.url} links={item.links} />
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}

function defaultOpen(sheet: NewsSheet | null): string[] {
  if (!sheet) return [];
  const macro = [...sheet.ahead, ...sheet.printed, ...(sheet.later ? [sheet.later] : [])].map((event) => event.id);
  const todayItems = sheet.symbols.flatMap((row) => row.items.filter((item) => item.date === sheet.today).map((item) => item.id));
  return [...macro, ...todayItems];
}

function toggle(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

function endSentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
