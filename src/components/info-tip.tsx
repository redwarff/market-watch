'use client';

import { useEffect, useRef, useState } from 'react';

export function InfoTip({ text }: { text: string }) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const open = hover || pinned;

  useEffect(() => {
    if (!pinned) return;
    function onPointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setPinned(false);
    }
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [pinned]);

  return (
    <span
      className="info"
      ref={ref}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        className="info-btn"
        type="button"
        aria-label="What this measures"
        aria-expanded={open}
        onClick={() => setPinned((value) => !value)}
      >
        i
      </button>
      {open ? (
        <span className="info-pop" role="tooltip">
          {text}
        </span>
      ) : null}
    </span>
  );
}
