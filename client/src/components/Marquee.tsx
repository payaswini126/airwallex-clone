import type { ReactNode } from 'react';

export default function Marquee({ items, reverse = false, label }: { items: ReactNode[]; reverse?: boolean; label: string }) {
  return (
    <div className={`marquee ${reverse ? 'marquee--rev' : ''}`} role="marquee" aria-label={label}>
      <div className="marquee__track">
        {[0, 1].map((k) => (
          <div className="marquee__group" key={k} aria-hidden={k === 1}>
            {items.map((it, i) => <span className="marquee__item" key={i}>{it}</span>)}
          </div>
        ))}
      </div>
    </div>
  );
}
