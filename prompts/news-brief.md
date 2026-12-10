# News brief

"News brief" is the code word. Run this when the user says that, or asks to update the news brief, symbol news, upcoming events, or global and macro news. This is the watch-list brief for the app. It is not a general news roundup.

Do the steps in order. Do not invent dates, filings, cases, or price reactions. If a fact has no primary source URL, leave it out.

## Steps

1. Run `npm run brief -- context` from the repo root. Read the JSON. `today` is the New York session date. `briefedAt` is the last time that symbol was checked, in milliseconds, or null. `dates` are earnings and dividends already stored. `catalysts` are events already stored. `session` is the read currently on the News page, or null.
2. For each symbol, search the web.
   - Happened: price-moving facts since `briefedAt`. If `briefedAt` is null, use the last 14 days.
   - Upcoming: dated events that can reprice the stock, near or far. Include a filing deadline, a decision, a product date, or a guidance event. Skip routine appearances.
   - Earnings and dividends already in `dates` stay on that row. When the next report can move the stock, send a brief with the same `date` and `match` of `Earnings`, `Ex-dividend`, or `Dividend`. That replaces the generic note. Do not add a second copy of the same event. A routine dividend with no new fact can be left alone.
   - Skip recaps, "stock rises" stories, and anything whose only source is a rumor or a social post.
3. Also search for global news that can move markets: the Fed, inflation, jobs, and anything else dated and material. Recent means the last 14 days. Upcoming means the high-impact releases already on the economics calendar, through the last date that feed lists, plus any other real date further out. Skip routine weekly jobless claims unless the level itself has become the story.
4. Write `brief/news.json`, including a `global` array and a `session` read. Then run `npm run brief -- ingest brief/news.json`. The server also loads that file on startup when it has changed, which is how a deploy updates production.
5. Tell the user what was stored. For symbols: what is new, what is upcoming, and the branches that matter for the price. For global items: the fact, the live results page, and how each outcome tends to move markets and which watch symbols feel it. Link the source. If a symbol had nothing new, say so. Close with the session read: the tape, and the paths.

## What to keep

One item per event, not per article. Prefer the primary URL (the company, the SEC, a court, or a regulator). A major newsroom is fine when it is the source that reported the fact.

When an event is already in `catalysts`, send it again with the same `url` so the row updates. Do that when the status changed (upcoming to happened or missed) or the fact changed. Use a new URL only for a new event.

`checked` lists every symbol you reviewed, including symbols with no new items.

`impact` is `high` only when the event can move that stock on its own. Everything else worth keeping is `med`.

`fact` is one or two sentences of what is known, tied to the source. It is not a prediction.

`scenarios` are the prognosis. Each `result` is a distinct outcome. Each `pricing` is one or two sentences on how that outcome usually affects the price. No price targets. Upcoming items need two to four scenarios. Happened or missed items can have none when the outcome is already known, or two to four when it is still open.

Leave `date` as `""` when the event is real but has no day. Do not guess a day.

`links` are extra pages that help read the result as it happens, such as a statement comparison or the CME FedWatch tool. Each has a short `label` and an `url`. Do not repeat `url` or `liveUrl`. Use at most six. Leave the array out when there is nothing extra.

`match` on a symbol item is `Earnings`, `Ex-dividend`, or `Dividend` when the item belongs on that date row. Leave it empty for every other event. `Dividend` lands on the pay date, not the ex-dividend date.

## Shape

This is the shape only. Do not write this example into the file.

```json
{
  "checked": ["NVDA"],
  "items": [
    {
      "symbol": "NVDA",
      "url": "https://publisher.example/primary-story",
      "title": "Short event name",
      "kind": "filing",
      "status": "upcoming",
      "date": "2026-12-09",
      "source": "Publisher",
      "fact": "One sourced sentence.",
      "impact": "high",
      "scenarios": [
        {
          "result": "Files with no change to the numbers",
          "pricing": "Usually a small relief move, then the tape goes back to the prior story."
        },
        {
          "result": "Misses the deadline",
          "pricing": "Raises listing and disclosure risk. The stock often gaps down until a filing date is set."
        }
      ]
    }
  ]
}
```

`kind` is one of `filing`, `legal`, `regulatory`, `product`, `customer`, `guidance`, `other`.

`status` is `upcoming`, `happened`, or `missed`.

`title` is a short label, 60 characters or fewer. It is what shows on the watch row.

## Session

`session` is the read at the top of the News page. Send it on every run. `date` is `today` from the context. `read` is two or three sentences: what the tape is doing, why, and what would knock the read over. Use only facts already in this file. `paths` are two to four ways the session can play out. Each `result` is an outcome. Each `pricing` says what that usually does to rates, the dollar, and the watch symbols that feel it. No price targets.

```json
{
  "session": {
    "date": "2026-12-10",
    "read": "Two or three sentences tied to the items in this file.",
    "paths": [
      {
        "result": "One way the session can go",
        "pricing": "What that usually does to rates, the dollar, and the symbols that feel it."
      },
      {
        "result": "Another way",
        "pricing": "The other branch."
      }
    ]
  }
}
```

## Global

`global` is the macro brief. Omit the key only if you are not updating it. An empty array clears the global brief.

Each item uses the same fact and scenario rules. `pricing` says what the outcome tends to do to rates, the dollar, and the watch-list symbols that feel it. Name those symbols in `symbols`.

`match` is a short phrase from the economics-calendar name, such as `FOMC Rate` or `CPI`. When it appears in a release on the same `date`, that row uses this brief instead of the general description. Leave `match` empty to show the item as its own row. If several releases contain the phrase, the one where it appears earliest in the name wins, so `CPI` stays on the headline CPI and not on Core CPI.

The same source page can cover two months. Send both items. They stay separate when the date or the match differs.

`at` is the Eastern clock as `HH:MM`, or empty. The calendar turns that into the viewer's local time and shows Eastern underneath, the same way it shows a release that has no brief. `time` can stay as the Eastern label in the file. The page does not use it as the clock.

`url` is the source of the fact. `liveUrl` is the page that prints the number when it is released, such as the Fed statement or the BLS CPI release. Use it whenever that page exists.

```json
{
  "global": [
    {
      "url": "https://www.bls.gov/schedule/news_release/cpi.htm",
      "liveUrl": "https://www.bls.gov/news.release/cpi.htm",
      "title": "November CPI",
      "status": "upcoming",
      "date": "2026-12-10",
      "time": "8:30 a.m. ET",
      "at": "08:30",
      "match": "CPI",
      "source": "BLS",
      "fact": "One sourced sentence.",
      "impact": "high",
      "symbols": ["GC=F", "BTC-USD"],
      "scenarios": [
        {
          "result": "Hotter than the prior month",
          "pricing": "Yields and the dollar usually rise. Gold and bitcoin tend to fall, and long-duration stocks on the watch list fall with them."
        },
        {
          "result": "Cooler than the prior month",
          "pricing": "Yields ease. Gold, bitcoin, and the growth names usually bounce."
        }
      ]
    }
  ]
}
```
