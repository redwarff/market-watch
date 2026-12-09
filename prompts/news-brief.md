# News brief

Run this when asked to update the news brief, symbol news, or upcoming events for the watch list.

Do the steps in order. Do not invent dates, filings, cases, or price reactions. If a fact has no primary source URL, leave it out.

## Steps

1. Run `npm run brief -- context` from the repo root. Read the JSON. `today` is the New York session date. `briefedAt` is the last time that symbol was checked, in milliseconds, or null. `dates` are earnings and dividends already stored. `catalysts` are events already stored.
2. For each symbol, search the web.
   - Happened: price-moving facts since `briefedAt`. If `briefedAt` is null, use the last 14 days.
   - Upcoming: dated events that can reprice the stock, near or far. Include a filing deadline, a decision, a product date, or a guidance event. Skip routine appearances.
   - Skip earnings and dividends already listed in `dates`.
   - Skip recaps, "stock rises" stories, and anything whose only source is a rumor or a social post.
3. Write `brief/news.json`. Then run `npm run brief -- ingest brief/news.json`. The server also loads that file on startup when it has changed, which is how a deploy updates production.
4. Tell the user what was stored, symbol by symbol: what is new, what is upcoming, and the branches that matter for the price. Link the source. If a symbol had nothing new, say so.

## What to keep

One item per event, not per article. Prefer the primary URL (the company, the SEC, a court, or a regulator). A major newsroom is fine when it is the source that reported the fact.

When an event is already in `catalysts`, send it again with the same `url` so the row updates. Do that when the status changed (upcoming to happened or missed) or the fact changed. Use a new URL only for a new event.

`checked` lists every symbol you reviewed, including symbols with no new items.

`impact` is `high` only when the event can move that stock on its own. Everything else worth keeping is `med`.

`fact` is one or two sentences of what is known, tied to the source. It is not a prediction.

`scenarios` are the prognosis. Each `result` is a distinct outcome. Each `pricing` is one or two sentences on how that outcome usually affects the price. No price targets. Upcoming items need two to four scenarios. Happened or missed items can have none when the outcome is already known, or two to four when it is still open.

Leave `date` as `""` when the event is real but has no day. Do not guess a day.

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
