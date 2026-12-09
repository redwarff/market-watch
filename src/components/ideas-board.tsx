'use client';

import Link from 'next/link';
import { IDEAS } from '@/lib/ideas';

export function IdeasBoard() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Ideas</h1>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>
            Studies you can open. Each one keeps its own view.
          </p>
        </div>
        <span className="muted">{IDEAS.length} {IDEAS.length === 1 ? 'idea' : 'ideas'}</span>
      </div>
      <div className="idea-list">
        {IDEAS.map((idea) => (
          <Link key={idea.id} href={`/ideas/${idea.id}`} className="panel idea-row">
            <div>
              <p className="kicker" style={{ margin: '0 0 0.3rem' }}>Pair</p>
              <h2>{idea.title}</h2>
              <p>{idea.summary}</p>
            </div>
            <span className="num muted">
              {idea.base} · {idea.compare}
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
