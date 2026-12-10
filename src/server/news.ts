import { repo } from '@/db';
import type { MacroEvent, SessionRead } from '@/lib/types';
import { readStoredSession } from '@/server/brief-apply';
import { selectSessionCatalysts, selectSessionLead, type SessionCatalyst } from '@/server/brief';
import { calendarView } from '@/server/calendar';

export type NewsSymbol = {
  symbol: string;
  name: string;
  price: number | null;
  prevClose: number | null;
  items: SessionCatalyst[];
};

export type NewsSheet = {
  today: string;
  session: (SessionRead & { current: boolean }) | null;
  focus: {
    next: { name: string; scheduledAt: number } | null;
    lead: { symbol: string; title: string } | null;
  };
  ahead: MacroEvent[];
  printed: MacroEvent[];
  later: MacroEvent | null;
  symbols: NewsSymbol[];
};

export async function newsView(now = Date.now()): Promise<NewsSheet> {
  const calendar = await calendarView();
  const today = calendar.today;
  const todayHigh = calendar.events.filter((event) => event.day === today && event.importance === 'high');
  const ahead = todayHigh.filter((event) => event.scheduledAt > now);
  const printed = todayHigh.filter((event) => event.scheduledAt <= now);
  const later =
    todayHigh.length === 0
      ? (calendar.events.find((event) => event.importance === 'high' && event.scheduledAt > now) ?? null)
      : null;
  const tickers = repo.listTickers();
  const names = new Map(tickers.map((ticker) => [ticker.id, ticker]));
  const snapshots = new Map(repo.allSnapshots().map((snapshot) => [snapshot.tickerId, snapshot]));
  const picked = selectSessionCatalysts(
    repo.listCatalysts().flatMap((item) => {
      const ticker = names.get(item.tickerId);
      return ticker ? [{ ...item, symbol: ticker.symbol }] : [];
    }),
    today,
  );
  const bySymbol = new Map<string, SessionCatalyst[]>();
  for (const item of picked) {
    const list = bySymbol.get(item.symbol) ?? [];
    list.push(item);
    bySymbol.set(item.symbol, list);
  }
  const lead = selectSessionLead(picked, today);
  const stored = readStoredSession();
  return {
    today,
    session: stored ? { ...stored, current: stored.date === today } : null,
    focus: {
      next: ahead[0] ? { name: ahead[0].name, scheduledAt: ahead[0].scheduledAt } : null,
      lead: lead ? { symbol: lead.symbol, title: lead.title } : null,
    },
    ahead,
    printed,
    later,
    symbols: tickers
      .filter((ticker) => bySymbol.has(ticker.symbol))
      .map((ticker) => {
        const snapshot = snapshots.get(ticker.id);
        return {
          symbol: ticker.symbol,
          name: ticker.name,
          price: snapshot?.price ?? null,
          prevClose: snapshot?.prevClose ?? null,
          items: bySymbol.get(ticker.symbol) ?? [],
        };
      }),
  };
}
