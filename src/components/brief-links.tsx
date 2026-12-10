import type { BriefLink } from '@/lib/types';

export function BriefLinks({
  source,
  url,
  liveUrl,
  links,
}: {
  source: string;
  url: string;
  liveUrl?: string;
  links: BriefLink[];
}) {
  return (
    <p>
      <a href={url} target="_blank" rel="noreferrer">
        {source}
      </a>
      {liveUrl ? (
        <>
          {' · '}
          <a href={liveUrl} target="_blank" rel="noreferrer">
            Live results
          </a>
        </>
      ) : null}
      {links.map((link) => (
        <span key={`${link.label}:${link.url}`}>
          {' · '}
          <a href={link.url} target="_blank" rel="noreferrer">
            {link.label}
          </a>
        </span>
      ))}
    </p>
  );
}
